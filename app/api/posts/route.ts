import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Application, Connection, Follow, Post, SavedPost, User } from "@/lib/server/models";
import { notify, notifyFollowersOfClientPost } from "@/lib/server/notify";
import { notifyMatchedMembers } from "@/lib/server/retention-notify";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { escapeRegex, isValidId, serializePost } from "@/lib/server/serialize";
import { LIMITS, cleanSkills, textError } from "@/lib/limits";
import { matchReason, matchedSkills } from "@/lib/server/match";
import { companyGateResponse, verificationGate } from "@/lib/server/student-verification";
import { rateLimit } from "@/lib/server/rate-limit";

const POST_TYPES = ["post", "project", "gig", "request"];

async function savedPostIds(userId: string | null, postIds: string[]) {
  if (!userId || postIds.length === 0) return new Set<string>();
  const rows = await SavedPost.find({ userId, postId: { $in: postIds } }).select("postId").lean();
  return new Set(rows.map((row: { postId: unknown }) => String(row.postId)));
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const type = params.get("type");
    const author = params.get("author");
    const q = (params.get("q") || "").trim();
    if (q.length > LIMITS.search) {
      return NextResponse.json({ error: `Search is too long (${LIMITS.search} characters max).` }, { status: 400 });
    }
    const mine = params.get("mine") === "1";
    const network = params.get("network") === "1";
    const commentsBy = params.get("comments_by");
    if (commentsBy) {
      if (!isValidId(commentsBy)) return NextResponse.json({ error: "Invalid member." }, { status: 400 });
      await connectDb();
      const rows = await Post.find({ "comments.authorId": commentsBy })
        .select("title body postType authorId comments createdAt")
        .populate("authorId", "name role avatarUrl companyName headline institute degree semester companyType industry")
        .sort({ updatedAt: -1 }).limit(30).lean();
      const activity = [];
      for (const post of rows as Record<string, any>[]) {
        for (const comment of post.comments || []) {
          if (String(comment.authorId) === commentsBy) {
            activity.push({
              id: String(comment._id || ""),
              body: comment.body || "",
              created_at: comment.createdAt ? new Date(comment.createdAt).toISOString() : null,
              post_id: String(post._id),
              post_title: post.title || String(post.body || "").slice(0, 80),
              post_author: post.authorId && typeof post.authorId === "object"
                ? { id: String(post.authorId._id), name: post.authorId.companyName || post.authorId.name || "Member" }
                : null,
            });
          }
        }
      }
      activity.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      return NextResponse.json({ comments: activity.slice(0, 30) });
    }
    const before = params.get("before");
    const limitParam = Math.min(50, Math.max(1, Number(params.get("limit") || 30) || 30));

    const me = await getAuthUser();
    if (mine && !me) return unauthorized("Sign in to see your posts.");
    if (author && !isValidId(author)) {
      return NextResponse.json({ error: "Invalid author." }, { status: 400 });
    }

    await connectDb();
    const query: Record<string, unknown> = {};
    if (type && POST_TYPES.includes(type)) query.postType = type;
    if (mine && me) query.authorId = me.id;
    else if (author) query.authorId = author;
    else if (network && me) {
      // Network tab: own posts + accepted connections + followed pages.
      const [conns, follows] = await Promise.all([
        Connection.find({ status: "accepted", $or: [{ requesterId: me.id }, { receiverId: me.id }] }).select("requesterId receiverId").lean(),
        Follow.find({ followerId: me.id }).select("followingId").lean(),
      ]);
      const authorIds = new Set<string>([me.id]);
      for (const c of conns as Record<string, unknown>[]) {
        authorIds.add(String(c.requesterId) === me.id ? String(c.receiverId) : String(c.requesterId));
      }
      for (const f of follows as Record<string, unknown>[]) authorIds.add(String(f.followingId));
      query.authorId = { $in: [...authorIds] };
    }
    if (q) {
      const pattern = new RegExp(escapeRegex(q), "i");
      query.$or = [{ title: pattern }, { body: pattern }];
    }

    // Scheduled posts stay private until their time (owner sees them in
    // mine/author-own lists). Connections-only posts: author + accepted
    // connections. Not-interested posts are hidden for that member.
    const nowDate = new Date();
    const ownList = Boolean(me && (mine || author === me.id));
    if (!ownList) query.$and = [...((query.$and as unknown[]) || []), { $or: [{ scheduledAt: null }, { scheduledAt: { $exists: false } }, { scheduledAt: { $lte: nowDate } }] }];
    if (me) {
      const meRow = await User.findById(me.id).select("hiddenPostIds").lean();
      const hidden = ((meRow as any)?.hiddenPostIds || []).map(String);
      if (hidden.length) query._id = { $nin: hidden };
      if (!ownList) {
        const conns = await Connection.find({ status: "accepted", $or: [{ requesterId: me.id }, { receiverId: me.id }] }).select("requesterId receiverId").lean();
        const connIds = new Set<string>([me.id]);
        for (const c of conns as Record<string, unknown>[]) connIds.add(String(c.requesterId) === me.id ? String(c.receiverId) : String(c.requesterId));
        query.$and = [...((query.$and as unknown[]) || []), { $or: [{ audience: { $ne: "connections" } }, { authorId: { $in: [...connIds] } }] }];
      }
    } else if (!ownList) {
      query.audience = { $ne: "connections" };
    }
    if (before && !Number.isNaN(new Date(before).getTime())) query.createdAt = { $lt: new Date(before) };
    const posts = await Post.find(query).sort({ createdAt: -1 }).limit(limitParam)
      .populate("authorId", "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus")
      .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name avatarUrl").populate({ path: "repostOf", select: "title body media createdAt authorId", populate: { path: "authorId", select: "name role avatarUrl companyName headline institute degree semester companyType industry verified" } }).lean();

    const postIds = posts.map((post: { _id: unknown }) => String(post._id));
    const [saved, viewer, myApplications, applicationRows] = await Promise.all([
      savedPostIds(me?.id || null, postIds),
      me ? User.findById(me.id).select("skills").lean() : null,
      me && postIds.length
        ? Application.find({ applicantId: me.id, postId: { $in: postIds } }).select("postId").lean()
        : [],
      postIds.length
        ? Application.aggregate([
            { $match: { postId: { $in: posts.map((post: { _id: unknown }) => post._id) } } },
            { $group: { _id: "$postId", count: { $sum: 1 } } },
          ])
        : [],
    ]);
    const appliedIds = new Set((myApplications as { postId: unknown }[]).map((row) => String(row.postId)));
    const applicationCounts = new Map(
      (applicationRows as Record<string, unknown>[]).map((row) => [String(row._id), Number(row.count) || 0]),
    );
    const viewerSkills: string[] = Array.isArray((viewer as { skills?: unknown } | null)?.skills)
      ? ((viewer as { skills: string[] }).skills)
      : [];
    const serialized = posts.map((post: Record<string, any>) => {
      const matched = matchedSkills(post, viewerSkills);
      return {
        post,
        matched,
        value: serializePost(post, saved.has(String(post._id)), {
          matched_skills: matched,
          match_reason: matchReason(matched),
          applied: appliedIds.has(String(post._id)),
          application_count: applicationCounts.get(String(post._id)) || 0,
        }),
      };
    });
    // Skill-matched feed: gigs/projects/requests matching the viewer's
    // skills rank first (more matched skills first), then newest. A
    // profile's own post list and search results stay chronological.
    if (!author && !mine && !q && viewerSkills.length) {
      serialized.sort((a, b) => {
        if (b.matched.length !== a.matched.length) return b.matched.length - a.matched.length;
        return new Date(b.post.createdAt).getTime() - new Date(a.post.createdAt).getTime();
      });
    }
    const last = posts[posts.length - 1] as { createdAt?: Date } | undefined;
    return NextResponse.json({
      posts: serialized.map((row) => row.value),
      next_before: posts.length === limitParam && last?.createdAt ? new Date(last.createdAt).toISOString() : null,
    });
  } catch (error) {
    return serverError(error, "GET /api/posts");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to publish.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const limited = rateLimit(`post:${me.id}`, 10, 60 * 60 * 1000);
    if (limited) return limited;
    const body = await readJson(request);
    const postType = POST_TYPES.includes(body.post_type) ? body.post_type : "post";
    const text = String(body.body || "").trim();
    const title = String(body.title || "").trim();
    const kind = ["post","article","event","celebration","poll","document","opportunity","video","photo"].includes(body.kind) ? body.kind : "post";
    const audience = body.audience === "connections" ? "connections" : "anyone";
    const repostOf = body.repost_of && isValidId(body.repost_of) ? String(body.repost_of) : null;
    if (!text && !repostOf) return NextResponse.json({ error: "Write something first." }, { status: 400 });
    if (postType !== "post" && !title) {
      return NextResponse.json({ error: "Add a title for this post type." }, { status: 400 });
    }
    const invalid = textError("Title", title, LIMITS.postTitle) || textError("Description", text, LIMITS.postBody);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    const { skills, error: skillsInvalid } = cleanSkills(body.skills);
    if (skillsInvalid) return NextResponse.json({ error: skillsInvalid }, { status: 400 });

    let price: number | undefined;
    if (body.price !== undefined && body.price !== null && body.price !== "") {
      price = Number(body.price);
      if (!Number.isFinite(price) || price < 0 || price > LIMITS.priceMax) {
        return NextResponse.json({ error: `Price must be between 0 and ${LIMITS.priceMax.toLocaleString("en-US")}.` }, { status: 400 });
      }
    }

    const media: { url: string; type: string; name?: string }[] = [];
    if (body.media !== undefined) {
      if (!Array.isArray(body.media)) {
        return NextResponse.json({ error: "Media must be a list of files." }, { status: 400 });
      }
      if (body.media.length > LIMITS.mediaMax) {
        return NextResponse.json({ error: `Add at most ${LIMITS.mediaMax} photos or videos.` }, { status: 400 });
      }
      for (const item of body.media) {
        const url = String(item?.url || "").trim();
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          return NextResponse.json({ error: "One of the media links is not valid." }, { status: 400 });
        }
        if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com") {
          return NextResponse.json({ error: "Media must be uploaded through Talaash." }, { status: 400 });
        }
        const mediaInvalid =
          textError("Media link", url, LIMITS.mediaUrl) ||
          textError("Media name", String(item?.name || ""), LIMITS.mediaName) ||
          textError("Media type", String(item?.type || ""), LIMITS.mediaType);
        if (mediaInvalid) return NextResponse.json({ error: mediaInvalid }, { status: 400 });
        media.push({
          url,
          type: typeof item?.type === "string" && item.type ? item.type : "image",
          name: typeof item?.name === "string" && item.name ? item.name : undefined,
        });
      }
    }

    await connectDb();
    // Pending companies cannot publish gigs/requests/projects yet.
    if (postType !== "post") {
      const actorRow = await User.findById(me.id).select("role companyStatus").lean();
      const companyGate = companyGateResponse(actorRow);
      if (companyGate) return companyGate;
    }
    // Idempotency: a double-click / retry of the same post within
    // 15 seconds returns the existing post instead of a duplicate.
    const duplicate = await Post.findOne({
      authorId: me.id, postType, title: title || undefined, body: text,
      createdAt: { $gte: new Date(Date.now() - 15000) },
    }).sort({ createdAt: -1 }).lean();
    if (duplicate) {
      const existing = await Post.findById(duplicate._id)
        .populate("authorId", "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus")
        .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name avatarUrl").populate({ path: "repostOf", select: "title body media createdAt authorId", populate: { path: "authorId", select: "name role avatarUrl companyName headline institute degree semester companyType industry verified" } }).lean();
      return NextResponse.json({ post: serializePost(existing, false), duplicate: true }, { status: 200 });
    }
    let scheduledAt: Date | undefined;
    if (body.scheduled_at) {
      const when = new Date(String(body.scheduled_at));
      if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now() || when.getTime() > Date.now() + 30 * 24 * 3600 * 1000)
        return NextResponse.json({ error: "Schedule a time within the next 30 days." }, { status: 400 });
      scheduledAt = when;
    }
    const pollOptions = kind === "poll" && Array.isArray(body.poll_options)
      ? body.poll_options.map((o: unknown) => String(o || "").trim()).filter(Boolean).slice(0, 4).map((text2: string) => ({ text: text2.slice(0, 120), votes: [] }))
      : [];
    if (kind === "poll" && pollOptions.length < 2) return NextResponse.json({ error: "Add at least two poll options." }, { status: 400 });
    let linkUrl: string | undefined;
    if (body.link_url) { try { const u = new URL(String(body.link_url)); if (!["http:","https:"].includes(u.protocol)) throw new Error(); linkUrl = u.toString().slice(0, 500); } catch { return NextResponse.json({ error: "Link must start with http:// or https://" }, { status: 400 }); } }
    const eventAt = kind === "event" && body.event_at && !Number.isNaN(new Date(String(body.event_at)).getTime()) ? new Date(String(body.event_at)) : undefined;
    if (repostOf) { await connectDb(); const orig = await Post.exists({ _id: repostOf }); if (!orig) return NextResponse.json({ error: "Original post not found." }, { status: 404 }); }
    const created = await Post.create({
      authorId: me.id,
      postType,
      title: title || undefined,
      body: text || "Reposted",
      price,
      skills: postType === "post" ? [] : skills,
      media,
      kind, audience, scheduledAt, repostOf: repostOf || undefined, linkUrl, eventAt,
      eventLocation: kind === "event" ? String(body.event_location || "").trim().slice(0, 160) || undefined : undefined,
      pollOptions,
    });
    const post = await Post.findById(created._id)
      .populate("authorId", "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus")
      .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name avatarUrl").populate({ path: "repostOf", select: "title body media createdAt authorId", populate: { path: "authorId", select: "name role avatarUrl companyName headline institute degree semester companyType industry verified" } }).lean();
    // Client page published: every follower gets an in-app
    // notification + email. Best-effort, never blocks publishing.
    const author = await User.findById(me.id).select("name role companyName").lean();
    if (author?.role === "Client" && !scheduledAt) {
      const link = postType === "post" ? `/feed#post-${String(created._id)}` : `/explore/${String(created._id)}`;
      await notifyFollowersOfClientPost({
        clientId: me.id,
        clientLabel: author.companyName || author.name || "A company you follow",
        postType,
        title,
        link,
      });
    }
    // Instant matched alert: students whose skills match a new
    // gig/project/request hear about it now (preference-respecting,
    // followers already notified above are not notified twice).
    if (postType !== "post" && !scheduledAt) {
      await notifyMatchedMembers({
        authorId: me.id, title, body: text, skills,
        kindLabel: postType === "request" ? "company request" : postType,
        link: `/explore/${String(created._id)}`,
      });
    }
    if (!scheduledAt) {
      // @username mentions notify the mentioned member (real accounts only).
      const mentions = [...new Set((text.match(/@([a-z0-9][a-z0-9-]{2,29})/gi) || []).map((m) => m.slice(1).toLowerCase()))].slice(0, 10);
      if (mentions.length) {
        const mentioned = await User.find({ username: { $in: mentions } }).select("_id name").lean();
        const actorName = author?.name || "Someone";
        for (const m of mentioned as Record<string, any>[]) if (String(m._id) !== me.id)
          await notify(String(m._id), "mention", `${actorName} mentioned you in a post.`, `/feed#post-${String(created._id)}`, me.id);
      }
      if (repostOf) {
        const orig = await Post.findById(repostOf).select("authorId").lean();
        if (orig && String(orig.authorId) !== me.id)
          await notify(String(orig.authorId), "repost", `${author?.name || "Someone"} reposted your post.`, `/feed#post-${String(created._id)}`, me.id);
      }
    }
    return NextResponse.json({ post: serializePost(post, false), scheduled: Boolean(scheduledAt) }, { status: 201 });
  } catch (error) {
    return serverError(error, "POST /api/posts");
  }
}
