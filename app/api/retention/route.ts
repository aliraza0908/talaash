import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import {
  Application, Connection, Follow, Opportunity, OpportunityApplication, Post, User,
} from "@/lib/server/models";
import {
  ChallengeEntry, ProfileView, RetentionSettings, SkillEndorsement, getRetentionSettings,
} from "@/lib/server/retention-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeAuthor, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { matchedSkills } from "@/lib/server/match";
import { eligibilityReasons } from "@/lib/opportunities";
import { checklistProgress, dailyPrompt, isProfileComplete, pkDay, profileChecklist, streakFromDays } from "@/lib/retention";
import { verificationGate } from "@/lib/server/student-verification";
import { rateLimit } from "@/lib/server/rate-limit";

/* eslint-disable @typescript-eslint/no-explicit-any */

const DAY = 24 * 60 * 60 * 1000;

async function acceptedConnectionIds(userId: string): Promise<string[]> {
  const rows = await Connection.find({
    status: "accepted",
    $or: [{ requesterId: userId }, { receiverId: userId }],
  }).select("requesterId receiverId").lean();
  return rows.map((r: any) => String(String(r.requesterId) === userId ? r.receiverId : r.requesterId));
}

async function endorsementsFor(profileId: string, viewerId: string) {
  const rows = await SkillEndorsement.find({ toId: profileId })
    .sort({ createdAt: -1 }).limit(200)
    .populate("fromId", "name avatarUrl role").lean();
  const bySkill = new Map<string, { skill: string; count: number; endorsed_by_me: boolean; endorsers: { id: string; name: string; avatar_url: string | null }[] }>();
  for (const row of rows as any[]) {
    const key = String(row.skillKey);
    const entry = bySkill.get(key) || { skill: row.skill as string, count: 0, endorsed_by_me: false, endorsers: [] as { id: string; name: string; avatar_url: string | null }[] };
    entry.count += 1;
    if (String(row.fromId?._id || row.fromId) === viewerId) entry.endorsed_by_me = true;
    if (row.fromId && typeof row.fromId === "object" && entry.endorsers.length < 5) {
      entry.endorsers.push({ id: String(row.fromId._id), name: row.fromId.name || "Member", avatar_url: row.fromId.avatarUrl || null });
    }
    bySkill.set(key, entry);
  }
  return [...bySkill.values()].sort((a, b) => b.count - a.count);
}

async function weeklyLeaderboard(viewerId: string) {
  const since = new Date(Date.now() - 7 * DAY);
  const optedIn = await RetentionSettings.find({ leaderboardOptIn: true }).select("userId").limit(200).lean();
  const ids = optedIn.map((r: any) => r.userId);
  if (!ids.length) return [];
  const users = await User.find({ _id: { $in: ids }, banned: { $ne: true }, emailVerified: { $ne: null } })
    .select("name avatarUrl role institute companyName").lean();
  const liveIds = users.map((u: any) => u._id);
  if (!liveIds.length) return [];
  const countBy = async (rows: any[]) => new Map(rows.map((r: any) => [String(r._id), Number(r.n) || 0]));
  const [posts, comments, endorsements, challenges, applications, oppApplications] = await Promise.all([
    Post.aggregate([{ $match: { authorId: { $in: liveIds }, createdAt: { $gte: since } } }, { $group: { _id: "$authorId", n: { $sum: 1 } } }]),
    Post.aggregate([
      { $match: { "comments.createdAt": { $gte: since } } },
      { $unwind: "$comments" },
      { $match: { "comments.authorId": { $in: liveIds }, "comments.createdAt": { $gte: since } } },
      { $group: { _id: "$comments.authorId", n: { $sum: 1 } } },
    ]),
    SkillEndorsement.aggregate([{ $match: { toId: { $in: liveIds }, createdAt: { $gte: since } } }, { $group: { _id: "$toId", n: { $sum: 1 } } }]),
    ChallengeEntry.aggregate([{ $match: { userId: { $in: liveIds }, createdAt: { $gte: since } } }, { $group: { _id: "$userId", n: { $sum: 1 } } }]),
    Application.aggregate([{ $match: { applicantId: { $in: liveIds }, createdAt: { $gte: since } } }, { $group: { _id: "$applicantId", n: { $sum: 1 } } }]),
    OpportunityApplication.aggregate([{ $match: { applicantId: { $in: liveIds }, createdAt: { $gte: since } } }, { $group: { _id: "$applicantId", n: { $sum: 1 } } }]),
  ]);
  const [postMap, commentMap, endorseMap, challengeMap, appMap, oppAppMap] = await Promise.all(
    [posts, comments, endorsements, challenges, applications, oppApplications].map(countBy),
  );
  return users.map((u: any) => {
    const id = String(u._id);
    const breakdown = {
      posts: postMap.get(id) || 0,
      comments: commentMap.get(id) || 0,
      endorsements_received: endorseMap.get(id) || 0,
      daily_prompts: challengeMap.get(id) || 0,
      applications: (appMap.get(id) || 0) + (oppAppMap.get(id) || 0),
    };
    // Transparent score, shown in the UI: post 3, comment 2, endorsement 2,
    // daily prompt 2, application 1. Real rows from the last 7 days only.
    const score = breakdown.posts * 3 + breakdown.comments * 2 + breakdown.endorsements_received * 2
      + breakdown.daily_prompts * 2 + breakdown.applications;
    return {
      id, name: u.companyName || u.name, avatar_url: u.avatarUrl || null,
      role: u.role, institute: u.institute || null,
      score, breakdown, is_me: id === viewerId,
    };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const profileParam = new URL(request.url).searchParams.get("profile");
    const meRow: any = await User.findById(me.id).lean();
    if (!meRow) return NextResponse.json({ error: "Profile not found." }, { status: 404 });

    // Profile-scoped read: endorsements + complete badge for that member,
    // and (owner only) who viewed them.
    if (profileParam) {
      if (!isValidId(profileParam)) return NextResponse.json({ error: "Invalid profile." }, { status: 400 });
      const target: any = await User.findById(profileParam).select("name role skills avatarUrl bio description city institute degree semester projects companyName companyType industry workWanted").lean();
      if (!target) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
      const isOwn = profileParam === me.id;
      const connectionIds = isOwn ? [] : await acceptedConnectionIds(me.id);
      let viewers: any[] = [];
      let viewCounts = { last_7_days: 0, last_30_days: 0 };
      if (isOwn) {
        const [rows, c7, c30] = await Promise.all([
          ProfileView.find({ viewedId: me.id }).sort({ createdAt: -1 }).limit(30)
            .populate("viewerId", "name avatarUrl role institute companyName").lean(),
          ProfileView.countDocuments({ viewedId: me.id, createdAt: { $gte: new Date(Date.now() - 7 * DAY) } }),
          ProfileView.countDocuments({ viewedId: me.id, createdAt: { $gte: new Date(Date.now() - 30 * DAY) } }),
        ]);
        const seen = new Set<string>();
        viewers = (rows as any[]).filter((r) => {
          const vid = String(r.viewerId?._id || r.viewerId || "");
          if (!vid || seen.has(vid)) return false;
          seen.add(vid);
          return true;
        }).slice(0, 10).map((r) => ({
          id: String(r.viewerId._id), name: r.viewerId.companyName || r.viewerId.name || "Member",
          avatar_url: r.viewerId.avatarUrl || null, role: r.viewerId.role || null,
          institute: r.viewerId.institute || null, viewed_at: toIso(r.updatedAt || r.createdAt),
        }));
        viewCounts = { last_7_days: c7, last_30_days: c30 };
      }
      const checklist = profileChecklist(target);
      return NextResponse.json({
        profile_id: profileParam,
        is_own: isOwn,
        can_endorse: !isOwn && connectionIds.includes(profileParam),
        endorsements: await endorsementsFor(profileParam, me.id),
        profile_complete: isProfileComplete(target),
        checklist: isOwn ? checklist : undefined,
        checklist_progress: checklistProgress(checklist),
        viewers: isOwn ? viewers : undefined,
        view_counts: isOwn ? viewCounts : undefined,
      });
    }

    // ---- "For you today" ----
    const since7 = new Date(Date.now() - 7 * DAY);
    const mySkills: string[] = Array.isArray(meRow.skills) ? meRow.skills : [];
    const [connectionIds, follows, settings] = await Promise.all([
      acceptedConnectionIds(me.id),
      Follow.find({ followerId: me.id, muted: { $ne: true } }).select("followingId").lean(),
      getRetentionSettings(me.id),
    ]);
    const followedIds = follows.map((f: any) => String(f.followingId));

    const [opportunities, myOppApplications, followedPosts, connectionPosts, newConnections, topProjectRows, myPostCount, myApplicationCount, challengeDays, todayEntry, leaderboard] = await Promise.all([
      Opportunity.find({ status: "approved", deadline: { $gt: new Date() }, createdAt: { $gte: since7 }, posterId: { $ne: me.id } })
        .sort({ createdAt: -1 }).limit(30)
        .populate("posterId", "name role avatarUrl companyName").lean(),
      OpportunityApplication.find({ applicantId: me.id }).select("opportunityId").lean(),
      followedIds.length
        ? Post.find({ authorId: { $in: followedIds }, createdAt: { $gte: since7 } })
            .sort({ createdAt: -1 }).limit(10)
            .populate("authorId", "name role avatarUrl companyName verified studentVerificationMethod studentVerificationStatus").lean()
        : [],
      connectionIds.length
        ? Post.find({ authorId: { $in: connectionIds }, createdAt: { $gte: since7 } })
            .sort({ createdAt: -1 }).limit(10)
            .populate("authorId", "name role avatarUrl companyName verified studentVerificationMethod studentVerificationStatus").lean()
        : [],
      Connection.find({
        status: "accepted", updatedAt: { $gte: since7 },
        $or: [{ requesterId: me.id }, { receiverId: me.id }],
      }).sort({ updatedAt: -1 }).limit(5)
        .populate("requesterId", "name avatarUrl role companyName")
        .populate("receiverId", "name avatarUrl role companyName").lean(),
      Post.find({ postType: "project", createdAt: { $gte: since7 } })
        .sort({ createdAt: -1 }).limit(100)
        .populate("authorId", "name role avatarUrl companyName verified studentVerificationMethod studentVerificationStatus").lean(),
      Post.countDocuments({ authorId: me.id }),
      Promise.all([
        Application.countDocuments({ applicantId: me.id }),
        OpportunityApplication.countDocuments({ applicantId: me.id }),
      ]).then(([a, b]) => a + b),
      ChallengeEntry.find({ userId: me.id }).sort({ day: -1 }).limit(60).select("day").lean(),
      ChallengeEntry.findOne({ userId: me.id, day: pkDay() }).lean(),
      weeklyLeaderboard(me.id),
    ]);

    const appliedOppIds = new Set(myOppApplications.map((r: any) => String(r.opportunityId)));
    const matchedOpportunities = (opportunities as any[])
      .filter((opp) => !appliedOppIds.has(String(opp._id)))
      .map((opp) => {
        const reasons: string[] = [];
        const ineligible = eligibilityReasons(opp.eligibility || {}, meRow);
        const skillHits = matchedSkills(
          { postType: "gig", title: opp.title, body: opp.description, skills: [] }, mySkills,
        );
        if (!ineligible.length) reasons.push("You meet the listed eligibility");
        if (skillHits.length) reasons.push(`Mentions your skill${skillHits.length > 1 ? "s" : ""}: ${skillHits.join(", ")}`);
        if (followedIds.includes(String(opp.posterId?._id || opp.posterId))) {
          reasons.push(`From ${opp.posterId?.companyName || opp.posterId?.name || "a company"} you follow`);
        }
        return { opp, reasons, eligible: !ineligible.length };
      })
      // Only opportunities the member is actually eligible for are
      // presented as matches; skill/follow reasons rank the explanation.
      .filter((row) => row.eligible)
      .slice(0, 5)
      .map(({ opp, reasons }) => ({
        id: String(opp._id), kind: "opportunity", type: opp.type,
        title: opp.title, organization: opp.organization || opp.posterId?.companyName || null,
        deadline: toIso(opp.deadline), created_at: toIso(opp.createdAt),
        reasons, link: "/opportunities",
      }));

    const postItem = (post: any, reason: string) => ({
      id: String(post._id), kind: "post", post_type: post.postType || "post",
      title: post.title || null, body: String(post.body || "").slice(0, 160),
      author: serializeAuthor(post.authorId), created_at: toIso(post.createdAt),
      likes: Array.isArray(post.likes) ? post.likes.length : 0,
      comments: Array.isArray(post.comments) ? post.comments.length : 0,
      reasons: [reason],
      link: post.postType === "post" ? `/feed#post-${String(post._id)}` : `/explore/${String(post._id)}`,
    });

    const followedItems = (followedPosts as any[]).slice(0, 5).map((post) =>
      postItem(post, `From ${post.authorId?.companyName || post.authorId?.name || "a company"} you follow`));
    const connectionItems = (connectionPosts as any[]).slice(0, 5).map((post) => {
      const hits = matchedSkills(post, mySkills);
      return postItem(post, hits.length
        ? `Posted by your connection ${post.authorId?.name || ""} · matches your skills: ${hits.join(", ")}`.trim()
        : `Posted by your connection ${post.authorId?.name || ""}`.trim());
    });
    const connectionEvents = (newConnections as any[]).map((row) => {
      const other = String(row.requesterId?._id || row.requesterId) === me.id ? row.receiverId : row.requesterId;
      return {
        id: String(row._id), kind: "connection",
        title: `You connected with ${other?.companyName || other?.name || "a member"}`,
        created_at: toIso(row.updatedAt), reasons: ["New connection this week"],
        link: other?._id ? `/u/${String(other._id)}` : "/network",
      };
    });

    const topProjects = (topProjectRows as any[])
      .map((post) => ({
        id: String(post._id), title: post.title || "Untitled project",
        body: String(post.body || "").slice(0, 140),
        author: serializeAuthor(post.authorId), created_at: toIso(post.createdAt),
        likes: Array.isArray(post.likes) ? post.likes.length : 0,
        comments: Array.isArray(post.comments) ? post.comments.length : 0,
        link: `/explore/${String(post._id)}`,
      }))
      .sort((a, b) => (b.likes + b.comments) - (a.likes + a.comments)
        || String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 5);

    const checklist = [
      ...profileChecklist(meRow),
      { key: "first_post", label: "Share your first post or project", done: myPostCount > 0, href: "/feed" },
      { key: "network", label: "Connect with someone or follow a company", done: connectionIds.length > 0 || followedIds.length > 0, href: "/network" },
      { key: "apply", label: "Apply to a gig or opportunity", done: myApplicationCount > 0, href: "/opportunities" },
    ];

    const prompt = dailyPrompt();
    return NextResponse.json({
      today: {
        matched_opportunities: matchedOpportunities,
        followed_company_posts: followedItems,
        connection_activity: [...connectionItems, ...connectionEvents]
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 6),
      },
      top_projects_week: topProjects,
      daily_prompt: {
        ...prompt, day: pkDay(),
        done_today: Boolean(todayEntry),
        my_answer: (todayEntry as any)?.body || null,
        streak: streakFromDays((challengeDays as any[]).map((r) => String(r.day))),
      },
      checklist,
      checklist_progress: checklistProgress(checklist),
      profile_complete: isProfileComplete(meRow),
      settings,
      leaderboard,
      leaderboard_note: "Opt-in only. Score = posts x3 + comments x2 + endorsements received x2 + daily prompts x2 + applications x1, from real activity in the last 7 days.",
    });
  } catch (error) {
    return serverError(error, "GET /api/retention");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const action = String(body.action || "");
    await connectDb();

    if (action === "profile_view") {
      if (!isValidId(body.user_id) || body.user_id === me.id) {
        return NextResponse.json({ ok: true, recorded: false });
      }
      const [target, viewer]: any[] = await Promise.all([
        User.findById(body.user_id).select("banned blockedUsers").lean(),
        User.findById(me.id).select("blockedUsers banned").lean(),
      ]);
      if (!target || target.banned || viewer?.banned) return NextResponse.json({ ok: true, recorded: false });
      const blocked = (list: unknown) => (Array.isArray(list) ? list.map(String) : []).includes(me.id);
      if (blocked(target.blockedUsers) || (viewer?.blockedUsers || []).map(String).includes(String(body.user_id))) {
        return NextResponse.json({ ok: true, recorded: false });
      }
      await ProfileView.findOneAndUpdate(
        { viewerId: me.id, viewedId: body.user_id, day: pkDay() },
        { $set: { expiresAt: new Date(Date.now() + 90 * DAY) } },
        { upsert: true, new: true },
      );
      return NextResponse.json({ ok: true, recorded: true });
    }

    if (action === "endorse" || action === "unendorse") {
      const gate = await verificationGate(me.id); if (gate) return gate;
      if (!isValidId(body.user_id) || body.user_id === me.id) {
        return NextResponse.json({ error: "Choose another member to endorse." }, { status: 400 });
      }
      const skillInput = String(body.skill || "").trim();
      if (!skillInput) return NextResponse.json({ error: "Choose a skill to endorse." }, { status: 400 });
      const target: any = await User.findById(body.user_id).select("name skills banned").lean();
      if (!target || target.banned) return NextResponse.json({ error: "Member not found." }, { status: 404 });
      const canonical = (target.skills || []).find(
        (s: string) => s.trim().toLowerCase() === skillInput.toLowerCase(),
      );
      if (!canonical) {
        return NextResponse.json({ error: "That skill is not on their profile." }, { status: 400 });
      }
      const connectionIds = await acceptedConnectionIds(me.id);
      if (!connectionIds.includes(body.user_id)) {
        return NextResponse.json({ error: "Only connections can endorse skills. Connect first." }, { status: 403 });
      }
      const skillKey = canonical.trim().toLowerCase();
      if (action === "unendorse") {
        await SkillEndorsement.deleteOne({ fromId: me.id, toId: body.user_id, skillKey });
      } else {
        const limited = rateLimit(`endorse:${me.id}`, 30, 60 * 60 * 1000);
        if (limited) return limited;
        try {
          await SkillEndorsement.create({ fromId: me.id, toId: body.user_id, skill: canonical, skillKey });
          const actor: any = await User.findById(me.id).select("name").lean();
          await notify(body.user_id, "endorsement",
            `${actor?.name || "A connection"} endorsed your ${canonical} skill.`, "/profile", me.id);
        } catch (e: any) {
          if (e?.code !== 11000) throw e; // already endorsed: idempotent
        }
      }
      return NextResponse.json({
        ok: true, endorsed: action === "endorse",
        endorsements: await endorsementsFor(body.user_id, me.id),
      });
    }

    if (action === "daily_prompt") {
      const gate = await verificationGate(me.id); if (gate) return gate;
      const answer = String(body.body || "").trim();
      if (answer.length < 10) {
        return NextResponse.json({ error: "Write at least a sentence (10 characters)." }, { status: 400 });
      }
      if (answer.length > 1000) {
        return NextResponse.json({ error: "Keep it under 1000 characters." }, { status: 400 });
      }
      const day = pkDay();
      const existing: any = await ChallengeEntry.findOne({ userId: me.id, day }).lean();
      const days = await ChallengeEntry.find({ userId: me.id }).sort({ day: -1 }).limit(60).select("day").lean();
      if (existing) {
        return NextResponse.json({
          ok: true, already_done: true, post_id: existing.postId ? String(existing.postId) : null,
          streak: streakFromDays(days.map((r: any) => String(r.day))),
        });
      }
      const prompt = dailyPrompt(day);
      // The answer becomes a real feed post, clearly labelled with the prompt.
      const post = await Post.create({
        authorId: me.id, postType: "post",
        body: `Daily prompt: ${prompt.text}\n\n${answer}`,
      });
      try {
        await ChallengeEntry.create({ userId: me.id, day, promptId: prompt.id, body: answer, postId: post._id });
      } catch (e: any) {
        if (e?.code === 11000) {
          await Post.deleteOne({ _id: post._id });
          return NextResponse.json({ ok: true, already_done: true, streak: streakFromDays(days.map((r: any) => String(r.day))) });
        }
        throw e;
      }
      return NextResponse.json({
        ok: true, already_done: false, post_id: String(post._id),
        streak: streakFromDays([day, ...days.map((r: any) => String(r.day))]),
      }, { status: 201 });
    }

    if (action === "settings") {
      const patch: Record<string, unknown> = {};
      if (body.leaderboard_opt_in !== undefined) patch.leaderboardOptIn = body.leaderboard_opt_in === true;
      if (body.instant_matched !== undefined) patch.instantMatched = body.instant_matched === true;
      if (body.email_digest !== undefined) {
        if (!["instant", "daily", "weekly", "off"].includes(body.email_digest)) {
          return NextResponse.json({ error: "Choose instant, daily, weekly or off." }, { status: 400 });
        }
        patch.emailDigest = body.email_digest;
      }
      if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
      await RetentionSettings.findOneAndUpdate(
        { userId: me.id }, { $set: patch }, { upsert: true, new: true },
      );
      // Keep the profile-page weekly opt-in in sync with the digest choice.
      if (patch.emailDigest !== undefined) {
        await User.findByIdAndUpdate(me.id, { weeklyDigest: patch.emailDigest === "weekly" });
      }
      return NextResponse.json({ ok: true, settings: await getRetentionSettings(me.id) });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    return serverError(error, "POST /api/retention");
  }
}
