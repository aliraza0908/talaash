import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, Follow, Post, User } from "@/lib/server/models";
import { ProfileView } from "@/lib/server/retention-models";
import { PostImpression, SearchAppearance } from "@/lib/server/analytics-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { ensureAdmin, isAdminEmail } from "@/lib/server/admin";
import { LIMITS, cleanAffiliations, cleanCgpa, cleanInternships, cleanProjects, cleanSkills, nameError, normalizeRollNumber, rollNumberError, textError } from "@/lib/limits";
import { DUPLICATE_ROLL_ERROR, duplicateRollFlag, isTrusted, studentVerification } from "@/lib/server/student-verification";
import { businessTypeError, degreeError, industryError, instituteError, instituteMatchesEmail, instituteMismatchError, semesterError } from "@/lib/profile-options";
import { isProfileComplete } from "@/lib/retention";

function publicProfile(user: Record<string, unknown>, includeEmail: boolean) {
  return {
    id: String(user._id),
    name: user.name,
    // Email is private: only the owner ever sees it.
    email: includeEmail ? user.email : null,
    role: user.role,
    institute: user.institute || null,
    degree: user.degree || null,
    semester: user.semester || null,
    city: user.city || null,
    skills: user.skills || [],
    bio: user.bio || null,
    work_wanted: user.workWanted || null,
    avatar_url: user.avatarUrl || null,
    username: user.username || null,
    headline: user.headline || null,
    cover_url: user.coverUrl || null,
    open_to: Array.isArray(user.openTo) ? user.openTo : [],
    services: Array.isArray(user.services) ? user.services : [],
    certifications: Array.isArray(user.certifications)
      ? (user.certifications as Record<string, unknown>[]).map((item) => ({
          name: item.name || "",
          issuer: item.issuer || null,
          issued: item.issued || null,
          credential_id: item.credentialId || null,
          url: item.url || null,
        }))
      : [],
    featured: Array.isArray(user.featured) ? (user.featured as Record<string, unknown>[]).map((f) => ({ kind: f.kind || "link", title: f.title || "", url: f.url || null, post_id: f.postId ? String(f.postId) : null, media_url: f.mediaUrl || null })) : [],
    courses: Array.isArray(user.courses) ? (user.courses as Record<string, unknown>[]).map((c) => ({ name: c.name || "", provider: c.provider || null })) : [],
    education_extra: Array.isArray(user.educationExtra) ? (user.educationExtra as Record<string, unknown>[]).map((e) => ({ school: e.school || "", degree: e.degree || null, period: e.period || null })) : [],
    recommendations: Array.isArray(user.recommendations) ? (user.recommendations as Record<string, any>[]).map((r) => ({ from_id: r.fromId ? String(r.fromId) : null, from_name: r.fromName || "Member", from_avatar_url: r.fromAvatarUrl || null, text: r.text || "", created_at: r.createdAt ? new Date(r.createdAt).toISOString() : null })) : [],
    website: user.website || null,
    birthday_month: user.showBirthday || includeEmail ? (user.birthdayMonth ?? null) : null,
    birthday_day: user.showBirthday || includeEmail ? (user.birthdayDay ?? null) : null,
    show_birthday: user.showBirthday === true,
    joined_at: user.createdAt ? new Date(user.createdAt as string).toISOString() : null,
    last_active_at: user.lastActiveAt ? new Date(user.lastActiveAt as string).toISOString() : null,
    company_name: user.companyName || null,
    company_type: user.companyType || null,
    industry: user.industry || null,
    description: user.description || null,
    cgpa: typeof user.cgpa === "number" ? user.cgpa : null,
    gender: includeEmail ? (user.gender || null) : null,
    province: user.province || null,
    projects: Array.isArray(user.projects)
      ? (user.projects as Record<string, unknown>[]).map((item) => ({
          title: item.title || "",
          description: item.description || "",
          link: item.link || null,
        }))
      : [],
    internships: Array.isArray(user.internships)
      ? (user.internships as Record<string, unknown>[]).map((item) => ({
          organization: item.organization || "",
          role: item.role || "",
          duration: item.duration || "",
        }))
      : [],
    affiliations: Array.isArray(user.affiliations)
      ? (user.affiliations as Record<string, any>[]).map((item) => {
          const company = item.companyId && typeof item.companyId === "object" ? item.companyId : null;
          return {
            company_id: String(company?._id || item.companyId || ""),
            company_name: company?.companyName || company?.name || null,
            company_avatar_url: company?.avatarUrl || null,
            role: item.role || "",
          };
        }).filter((item) => item.company_id)
      : [],
    // Phone/WhatsApp hidden unless owner opted in (or viewing own).
    phone: includeEmail || user.showPhone === true ? (user.phone || null) : null,
    show_phone: user.showPhone === true,
    weekly_digest: user.weeklyDigest === true,
    // Earned badge: every core profile checklist item is filled in.
    profile_complete: isProfileComplete(user as Parameters<typeof isProfileComplete>[0]),
    company_status: user.role === "Client" ? (user.companyStatus || "approved") : null,
    verified: isTrusted(user),
    // Public badge only; card image and roll number never leave the
    // owner/admin views below.
    verification_badge: studentVerification(user).badge,
    student_verification_status: studentVerification(user).status,
    student_verification_method: studentVerification(user).method,
    ...(includeEmail
      ? {
          roll_number: user.rollNumber || null,
          student_card_submitted: Boolean(user.studentCardUrl || user.studentCardUploadId),
          student_card_rejection_reason: user.studentCardRejectionReason || null,
          email_verified: Boolean(user.emailVerified),
          company_rejection_reason: user.companyRejectionReason || null,
        }
      : {}),
    is_admin: user.role === "Admin" || isAdminEmail(user.email),
    // Honest check only: the account email domain matches the institute.
    institute_verified: instituteMatchesEmail(String(user.institute || ""), String(user.email || "")),
  };
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const viewedParam = (new URL(request.url).searchParams.get("user") || me.id).trim().toLowerCase();
    await connectDb();
    // /u/<id> and /u/<username> both work.
    const user = isValidId(viewedParam)
      ? await User.findById(viewedParam).populate("affiliations.companyId", "name companyName avatarUrl role").lean()
      : await User.findOne({ username: viewedParam }).populate("affiliations.companyId", "name companyName avatarUrl role").lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    const viewedId = String((user as Record<string, unknown>)._id);
    // People under a company page: students who linked this company.
    let people: Record<string, unknown>[] = [];
    if ((user as Record<string, unknown>).role === "Client") {
      const rows = await User.find({
        "affiliations.companyId": viewedId,
        emailVerified: { $ne: null },
        banned: { $ne: true },
        studentVerificationStatus: { $nin: ["pending", "rejected"] },
      })
        .select("name avatarUrl institute degree semester city skills affiliations")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      people = rows.map((row: Record<string, any>) => ({
        id: String(row._id),
        name: row.name,
        avatar_url: row.avatarUrl || null,
        institute: row.institute || null,
        degree: row.degree || null,
        semester: row.semester || null,
        city: row.city || null,
        skills: row.skills || [],
        affiliation_role:
          (row.affiliations || []).find(
            (item: Record<string, unknown>) => String(item.companyId) === viewedId,
          )?.role || "",
      }));
    }
    if (viewedId === me.id) await ensureAdmin(user as { _id: unknown; email?: unknown; role?: unknown; banned?: unknown });
    const u = user as Record<string, any>;
    const [connectionsCount, followerCount, followingRows] = await Promise.all([
      Connection.countDocuments({ status: "accepted", $or: [{ requesterId: viewedId }, { receiverId: viewedId }] }),
      Follow.countDocuments({ followingId: viewedId }),
      Follow.find({ followerId: viewedId }).select("followingId").limit(50).lean(),
    ]);
    // Interests: real accounts this member follows.
    let interests: Record<string, unknown>[] = [];
    if (followingRows.length) {
      const rows = await User.find({ _id: { $in: followingRows.map((r: any) => r.followingId) }, banned: { $ne: true } })
        .select("name role avatarUrl companyName industry institute city username").limit(12).lean();
      interests = rows.map((r: any) => ({ id: String(r._id), name: r.name, role: r.role, avatar_url: r.avatarUrl || null, company_name: r.companyName || null, industry: r.industry || null, institute: r.institute || null, city: r.city || null, username: r.username || null }));
    }
    // Right rail: "People also viewed" from real co-viewing, topped up with
    // "People you may know" (same institute / skills / city). Never invented.
    const suggestionMap = new Map<string, Record<string, unknown>>();
    const viewers = await ProfileView.find({ viewedId }).select("viewerId").sort({ createdAt: -1 }).limit(50).lean();
    if (viewers.length) {
      const coViewed = await ProfileView.aggregate([
        { $match: { viewerId: { $in: viewers.map((v: any) => v.viewerId) }, viewedId: { $nin: [u._id, me.id] } } },
        { $group: { _id: "$viewedId", count: { $sum: 1 } } },
        { $sort: { count: -1 } }, { $limit: 6 },
      ]);
      if (coViewed.length) {
        const rows = await User.find({ _id: { $in: coViewed.map((r: any) => r._id) }, emailVerified: { $ne: null }, banned: { $ne: true }, studentVerificationStatus: { $nin: ["pending", "rejected"] } })
          .select("name role avatarUrl companyName industry institute degree city skills username headline").lean();
        for (const r of rows as any[]) suggestionMap.set(String(r._id), { id: String(r._id), name: r.name, role: r.role, avatar_url: r.avatarUrl || null, company_name: r.companyName || null, industry: r.industry || null, institute: r.institute || null, degree: r.degree || null, city: r.city || null, skills: r.skills || [], username: r.username || null, headline: r.headline || null, reason: "People also viewed" });
      }
    }
    if (suggestionMap.size < 6) {
      const or: Record<string, unknown>[] = [];
      if (u.institute) or.push({ institute: u.institute });
      if (Array.isArray(u.skills) && u.skills.length) or.push({ skills: { $in: u.skills } });
      if (u.city) or.push({ city: u.city });
      if (or.length) {
        const rows = await User.find({ _id: { $nin: [u._id, me.id, ...suggestionMap.keys()] }, role: { $in: ["Student", "Client"] }, emailVerified: { $ne: null }, banned: { $ne: true }, studentVerificationStatus: { $nin: ["pending", "rejected"] }, $or: or })
          .select("name role avatarUrl companyName industry institute degree city skills username headline").sort({ createdAt: -1 }).limit(6 - suggestionMap.size).lean();
        for (const r of rows as any[]) suggestionMap.set(String(r._id), { id: String(r._id), name: r.name, role: r.role, avatar_url: r.avatarUrl || null, company_name: r.companyName || null, industry: r.industry || null, institute: r.institute || null, degree: r.degree || null, city: r.city || null, skills: r.skills || [], username: r.username || null, headline: r.headline || null, reason: "People you may know" });
      }
    }
    // Connect/Message/Pending state for suggestion cards.
    if (suggestionMap.size) {
      const rels = await Connection.find({ $or: [{ requesterId: me.id }, { receiverId: me.id }] }).select("requesterId receiverId status").lean();
      for (const [sid, entry] of suggestionMap) {
        const rel = (rels as any[]).find((r) => String(r.requesterId) === sid || String(r.receiverId) === sid);
        entry.connection_status = !rel || rel.status === "declined" ? "none" : rel.status === "accepted" ? "accepted" : String(rel.requesterId) === me.id ? "pending_sent" : "pending_received";
        entry.connection_id = rel ? String(rel._id) : null;
      }
    }
    // Private dashboard: real tracked counts, owner only.
    let dashboard: Record<string, unknown> | null = null;
    if (viewedId === me.id) {
      await User.updateOne({ _id: me.id }, { lastActiveAt: new Date() });
      const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const [profileViews, postImpressions, searchAppearances] = await Promise.all([
        ProfileView.countDocuments({ viewedId: me.id, createdAt: { $gte: since } }),
        PostImpression.countDocuments({ authorId: me.id, createdAt: { $gte: since } }),
        SearchAppearance.countDocuments({ viewedId: me.id, createdAt: { $gte: since } }),
      ]);
      // Detail lists behind the counts (real rows only, owner only).
      const [viewRows, impressionRows, searchRows] = await Promise.all([
        ProfileView.find({ viewedId: me.id, createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(30).lean(),
        PostImpression.aggregate([{ $match: { authorId: new (await import("mongoose")).default.Types.ObjectId(me.id), createdAt: { $gte: since } } }, { $group: { _id: "$postId", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 20 }]),
        SearchAppearance.find({ viewedId: me.id, createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(30).lean(),
      ]);
      const personIds = [...new Set([...viewRows.map((r: any) => String(r.viewerId)), ...searchRows.map((r: any) => String(r.searcherId))])];
      const peopleRows = personIds.length ? await User.find({ _id: { $in: personIds } }).select("name avatarUrl headline role").lean() : [];
      const personMap = new Map((peopleRows as any[]).map((r) => [String(r._id), { id: String(r._id), name: r.name, avatar_url: r.avatarUrl || null, headline: r.headline || null, role: r.role }]));
      const postRows = impressionRows.length ? await Post.find({ _id: { $in: impressionRows.map((r: any) => r._id) } }).select("title body").lean() : [];
      const postMap = new Map((postRows as any[]).map((r) => [String(r._id), r.title || String(r.body || "").slice(0, 80)]));
      dashboard = {
        profile_views: profileViews, post_impressions: postImpressions, search_appearances: searchAppearances,
        viewers: viewRows.map((r: any) => ({ person: personMap.get(String(r.viewerId)) || null, at: r.createdAt ? new Date(r.createdAt).toISOString() : null })).filter((r: any) => r.person),
        impression_posts: impressionRows.map((r: any) => ({ post_id: String(r._id), title: postMap.get(String(r._id)) || "Post", count: r.count })),
        searchers: searchRows.map((r: any) => ({ person: personMap.get(String(r.searcherId)) || null, at: r.createdAt ? new Date(r.createdAt).toISOString() : null })).filter((r: any) => r.person),
      };
    }
    return NextResponse.json({
      profile: {
        ...publicProfile(u, viewedId === me.id), people, interests,
        connections_count: connectionsCount, follower_count: followerCount,
        following_count: followingRows.length,
        suggestions: [...suggestionMap.values()], dashboard,
      },
    });
  } catch (error) {
    return serverError(error, "GET /api/profile");
  }
}

export async function PATCH(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const patch: Record<string, unknown> = {};
    for (const [key, field, label, max] of [
      ["name", "name", "Full name", LIMITS.name],
      ["institute", "institute", "Institute", LIMITS.institute],
      ["degree", "degree", "Degree", LIMITS.degree],
      ["semester", "semester", "Semester", LIMITS.semester],
      ["city", "city", "City", LIMITS.city],
      ["bio", "bio", "Short intro", LIMITS.bio],
      ["work_wanted", "workWanted", "What work do you want?", LIMITS.workWanted],
      ["avatar_url", "avatarUrl", "Profile picture link", LIMITS.avatarUrl],
      ["headline", "headline", "Headline", 160],
      ["cover_url", "coverUrl", "Cover picture link", LIMITS.avatarUrl],
      ["company_name", "companyName", "Company name", LIMITS.companyName],
      ["company_type", "companyType", "Business type", LIMITS.companyType],
      ["industry", "industry", "Industry", LIMITS.industry],
      ["description", "description", "Description", LIMITS.description],
    ] as const) {
      if (body[key] === null) { patch[field] = null; continue; }
      if (typeof body[key] !== "string") continue;
      const value = body[key].trim();
      const invalid = textError(label, value, max);
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
      patch[field] = value || null;
    }
    if (body.skills !== undefined) {
      const { skills, error } = cleanSkills(body.skills);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.skills = skills;
    }
    if (body.cgpa !== undefined) {
      const { cgpa, error } = cleanCgpa(body.cgpa);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.cgpa = cgpa;
    }
    if (body.gender !== undefined) {
      if (!["female", "male", "other", null, ""].includes(body.gender)) return NextResponse.json({ error: "Choose a valid gender." }, { status: 400 });
      patch.gender = body.gender || null;
    }
    if (body.phone !== undefined) {
      const value = String(body.phone || "").trim();
      if (value && !/^[+0-9][0-9\s-]{6,18}$/.test(value)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
      patch.phone = value || null;
    }
    if (body.show_phone !== undefined) patch.showPhone = body.show_phone === true;
    if (body.weekly_digest !== undefined) patch.weeklyDigest = body.weekly_digest === true;
    if (body.province !== undefined) {
      const value = String(body.province || "").trim().slice(0, 60);
      patch.province = value || null;
    }
    if (body.projects !== undefined) {
      const { projects, error } = cleanProjects(body.projects);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.projects = projects;
    }
    if (body.internships !== undefined) {
      const { internships, error } = cleanInternships(body.internships);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.internships = internships;
    }
    let affiliationInputs: { company_id: string; role: string }[] | null = null;
    if (body.affiliations !== undefined) {
      const { affiliations, error } = cleanAffiliations(body.affiliations);
      if (error) return NextResponse.json({ error }, { status: 400 });
      affiliationInputs = affiliations;
    }
    if ("name" in patch) {
      const invalid = nameError(String(patch.name || ""));
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }
    if (typeof patch.avatarUrl === "string" && patch.avatarUrl &&
        !patch.avatarUrl.startsWith("https://res.cloudinary.com/")) {
      return NextResponse.json({ error: "Profile picture must be uploaded through Talaash." }, { status: 400 });
    }
    if (typeof patch.coverUrl === "string" && patch.coverUrl &&
        !patch.coverUrl.startsWith("https://res.cloudinary.com/")) {
      return NextResponse.json({ error: "Cover picture must be uploaded through Talaash." }, { status: 400 });
    }
    // Public username for /u/<username>: unique, URL-safe, reserved words blocked.
    if (body.username !== undefined) {
      const username = String(body.username || "").trim().toLowerCase();
      if (!username) patch.username = undefined;
      else if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(username)) {
        return NextResponse.json({ error: "Username must be 3-30 characters: small letters, numbers and hyphens, starting with a letter or number." }, { status: 400 });
      } else if (["admin","api","auth","feed","profile","network","messages","opportunities","companies","talent","explore","saved","dashboard","u","talaash","support","help"].includes(username)) {
        return NextResponse.json({ error: "That username is reserved. Choose another." }, { status: 400 });
      } else patch.username = username;
    }
    if (body.open_to !== undefined) {
      if (!Array.isArray(body.open_to)) return NextResponse.json({ error: "Open to must be a list." }, { status: 400 });
      patch.openTo = [...new Set(body.open_to.filter((v: unknown) => ["work","internship","gigs"].includes(String(v))))];
    }
    if (body.services !== undefined) {
      if (!Array.isArray(body.services)) return NextResponse.json({ error: "Services must be a list." }, { status: 400 });
      const services = body.services.map((v: unknown) => String(v || "").trim()).filter(Boolean);
      if (services.length > 10 || services.some((v: string) => v.length > 60)) {
        return NextResponse.json({ error: "Add at most 10 services, 60 characters each." }, { status: 400 });
      }
      patch.services = [...new Set(services)];
    }
    if (body.certifications !== undefined) {
      if (!Array.isArray(body.certifications)) return NextResponse.json({ error: "Certifications must be a list." }, { status: 400 });
      if (body.certifications.length > 10) return NextResponse.json({ error: "Add at most 10 certifications." }, { status: 400 });
      const certs = [];
      for (const item of body.certifications) {
        const name = String(item?.name || "").trim();
        if (!name) continue;
        const url = String(item?.url || "").trim();
        if (name.length > 120 || url.length > 300 || (url && !/^https:\/\//.test(url))) {
          return NextResponse.json({ error: "Check each certification name and link (links must start with https://)." }, { status: 400 });
        }
        certs.push({
          name,
          issuer: String(item?.issuer || "").trim().slice(0, 120) || undefined,
          issued: String(item?.issued || "").trim().slice(0, 40) || undefined,
          credentialId: String(item?.credential_id || item?.credentialId || "").trim().slice(0, 80) || undefined,
          url: url || undefined,
        });
      }
      patch.certifications = certs;
    }
    if (body.featured !== undefined) {
      if (!Array.isArray(body.featured) || body.featured.length > 6) return NextResponse.json({ error: "Add at most 6 featured items." }, { status: 400 });
      const featured = [];
      for (const item of body.featured) {
        const kind = ["post","article","link","media"].includes(item?.kind) ? item.kind : "link";
        const title = String(item?.title || "").trim().slice(0, 140);
        const url = String(item?.url || "").trim().slice(0, 500);
        if (url && !/^https:\/\//.test(url)) return NextResponse.json({ error: "Featured links must start with https://" }, { status: 400 });
        if (!title && !url && !item?.post_id) continue;
        featured.push({ kind, title: title || undefined, url: url || undefined, postId: isValidId(item?.post_id) ? item.post_id : undefined, mediaUrl: String(item?.media_url || "").startsWith("https://res.cloudinary.com/") ? String(item.media_url).slice(0, 500) : undefined });
      }
      patch.featured = featured;
    }
    if (body.courses !== undefined) {
      if (!Array.isArray(body.courses) || body.courses.length > 10) return NextResponse.json({ error: "Add at most 10 courses." }, { status: 400 });
      patch.courses = body.courses.map((c: any) => ({ name: String(c?.name || "").trim().slice(0, 140), provider: String(c?.provider || "").trim().slice(0, 100) || undefined })).filter((c: any) => c.name);
    }
    if (body.education_extra !== undefined) {
      if (!Array.isArray(body.education_extra) || body.education_extra.length > 6) return NextResponse.json({ error: "Add at most 6 education entries." }, { status: 400 });
      patch.educationExtra = body.education_extra.map((e: any) => ({ school: String(e?.school || "").trim().slice(0, 140), degree: String(e?.degree || "").trim().slice(0, 140) || undefined, period: String(e?.period || "").trim().slice(0, 60) || undefined })).filter((e: any) => e.school);
    }
    if (body.website !== undefined) {
      const website = String(body.website || "").trim().slice(0, 300);
      if (website && !/^https:\/\//.test(website)) return NextResponse.json({ error: "Website must start with https://" }, { status: 400 });
      patch.website = website || null;
    }
    if (body.birthday_month !== undefined || body.birthday_day !== undefined) {
      const m = Number(body.birthday_month), d = Number(body.birthday_day);
      if (body.birthday_month && (m < 1 || m > 12 || d < 1 || d > 31)) return NextResponse.json({ error: "Enter a valid birthday (month and day)." }, { status: 400 });
      patch.birthdayMonth = body.birthday_month ? m : null;
      patch.birthdayDay = body.birthday_month ? d : null;
    }
    if (body.show_birthday !== undefined) patch.showBirthday = body.show_birthday === true;
    const formatInvalid =
      instituteError(String(patch.institute || "")) ||
      degreeError(String(patch.degree || "")) ||
      semesterError(String(patch.semester || "")) ||
      businessTypeError(String(patch.companyType || "")) ||
      industryError(String(patch.industry || ""));
    if (formatInvalid) return NextResponse.json({ error: formatInvalid }, { status: 400 });
    if (body.roll_number !== undefined) {
      const rollInvalid = rollNumberError(body.roll_number);
      if (rollInvalid) return NextResponse.json({ error: rollInvalid }, { status: 400 });
      patch.rollNumber = normalizeRollNumber(body.roll_number);
    }
    await connectDb();
    const meRow = await User.findById(me.id)
      .select("email role institute rollNumber headline companyName internships affiliations studentVerificationMethod studentVerificationStatus")
      .lean();
    if (typeof patch.institute === "string" && patch.institute && meRow?.role === "Student" && meRow.studentVerificationMethod !== "card") {
      const mismatch = instituteMismatchError(patch.institute, String(meRow.email || ""));
      if (mismatch) return NextResponse.json({ error: mismatch }, { status: 400 });
    }
    // Changing institute or roll number after card approval means the
    // approved card no longer matches: back to pending review.
    if (
      meRow?.studentVerificationMethod === "card" &&
      meRow.studentVerificationStatus === "approved" &&
      ((typeof patch.institute === "string" && patch.institute && patch.institute !== meRow.institute) ||
        (typeof patch.rollNumber === "string" && patch.rollNumber !== (meRow.rollNumber || "")))
    ) {
      patch.studentVerificationStatus = "pending";
      patch.studentCardReviewedAt = null;
    }
    if (affiliationInputs) {
      if (affiliationInputs.some((item) => item.company_id === me.id)) {
        return NextResponse.json({ error: "You cannot add your own page as your company." }, { status: 400 });
      }
      if (affiliationInputs.length) {
        const companies = await User.find({
          _id: { $in: affiliationInputs.map((item) => item.company_id) },
          role: "Client",
          emailVerified: { $ne: null },
          banned: { $ne: true },
        }).select("_id").lean();
        if (companies.length !== affiliationInputs.length) {
          return NextResponse.json({ error: "Choose a company page that exists on Talaash." }, { status: 400 });
        }
      }
      patch.affiliations = affiliationInputs.map((item) => ({ companyId: item.company_id, role: item.role }));
    }
    if (typeof patch.institute === "string") {
      patch.instituteKey = patch.institute.trim().toLowerCase().replace(/\s+/g, " ") || undefined;
    }
    const finalInstitute = typeof patch.institute === "string" && patch.institute ? patch.institute : meRow?.institute;
    const finalRoll = typeof patch.rollNumber === "string" ? patch.rollNumber : meRow?.rollNumber;
    if (finalRoll && await duplicateRollFlag(me.id, finalInstitute, finalRoll)) {
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    // Catch-up "job change" signal: a real edit to role-bearing fields.
    const roleBearing = ["headline", "companyName", "internships", "affiliations"].some((k) => k in patch && JSON.stringify((patch as any)[k] ?? null) !== JSON.stringify((meRow as any)?.[k] ?? null));
    if (roleBearing) { patch.roleChangeAt = new Date(); patch.roleChangeLabel = String(patch.headline || patch.companyName || "Updated their role"); }
    patch.lastActiveAt = new Date();
    const update: Record<string, unknown> = { ...patch };
    if ("username" in patch && patch.username === undefined) { delete update.username; update.$unset = { username: 1 }; }
    const user = await User.findByIdAndUpdate(me.id, update, { new: true, runValidators: true })
      .populate("affiliations.companyId", "name companyName avatarUrl role")
      .lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, true),
    });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      const keyPattern = (error as { keyPattern?: Record<string, unknown> })?.keyPattern || {};
      if ("username" in keyPattern) return NextResponse.json({ error: "That username is already taken. Choose another." }, { status: 409 });
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    return serverError(error, "PATCH /api/profile");
  }
}
