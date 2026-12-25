import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Application, Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, toIso } from "@/lib/server/serialize";
import { verificationGate } from "@/lib/server/student-verification";
import { notify } from "@/lib/server/notify";
import { sendEmail } from "@/lib/server/email";

// Profile = CV apply. A student applies to a gig/project/request in one
// click; their profile is snapshotted onto the application so the owner
// sees exactly what was sent. One application per student per post.

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDoc = Record<string, any>;

function profileSnapshot(user: AnyDoc) {
  return {
    name: user.name || "Talaash member",
    institute: user.institute || null,
    degree: user.degree || null,
    semester: user.semester || null,
    cgpa: typeof user.cgpa === "number" ? user.cgpa : null,
    city: user.city || null,
    skills: user.skills || [],
    bio: user.bio || null,
    work_wanted: user.workWanted || null,
    avatar_url: user.avatarUrl || null,
    projects: (user.projects || []).map((item: AnyDoc) => ({
      title: item.title || "",
      description: item.description || "",
      link: item.link || null,
    })),
    internships: (user.internships || []).map((item: AnyDoc) => ({
      organization: item.organization || "",
      role: item.role || "",
      duration: item.duration || "",
    })),
    affiliations: (user.affiliations || []).map((item: AnyDoc) => {
      const company = item.companyId && typeof item.companyId === "object" ? item.companyId : null;
      return {
        company_id: String(company?._id || item.companyId || ""),
        company_name: company?.companyName || company?.name || null,
        role: item.role || "",
      };
    }),
  };
}

function serializeApplication(row: AnyDoc) {
  const post = row.postId && typeof row.postId === "object" ? row.postId : null;
  const applicant = row.applicantId && typeof row.applicantId === "object" ? row.applicantId : null;
  return {
    id: String(row._id),
    post_id: String(post?._id || row.postId || ""),
    post_title: post?.title || null,
    post_type: post?.postType || null,
    applicant_id: String(applicant?._id || row.applicantId || ""),
    owner_id: String(row.ownerId || ""),
    status: row.status || "submitted",
    snapshot: row.snapshot || {},
    created_at: toIso(row.createdAt),
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string));
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to apply.");
    const gate = await verificationGate(me.id);
    if (gate) return gate;
    const body = await readJson(request);
    const postId = String(body.post_id || "");
    if (!isValidId(postId)) {
      return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    }
    await connectDb();
    const [meUser, post] = await Promise.all([
      User.findById(me.id)
        .populate("affiliations.companyId", "name companyName")
        .lean(),
      Post.findById(postId).select("authorId postType title").lean(),
    ]);
    if (!meUser) return unauthorized("Sign in to apply.");
    if ((meUser as AnyDoc).role !== "Student") {
      return NextResponse.json(
        { error: "Only student profiles can apply. Company pages post gigs and projects for students." },
        { status: 403 },
      );
    }
    if (!post) return NextResponse.json({ error: "This post could not be found." }, { status: 404 });
    if (!["gig", "project", "request"].includes(String((post as AnyDoc).postType))) {
      return NextResponse.json({ error: "You can apply to gigs, projects and requests." }, { status: 400 });
    }
    const ownerId = String((post as AnyDoc).authorId);
    if (ownerId === me.id) {
      return NextResponse.json({ error: "You cannot apply to your own post." }, { status: 400 });
    }
    const existing = await Application.exists({ postId, applicantId: me.id });
    if (existing) {
      return NextResponse.json(
        { error: "You already applied to this. The owner can see your profile.", applied: true },
        { status: 409 },
      );
    }
    let created;
    try {
      created = await Application.create({
        postId,
        applicantId: me.id,
        ownerId,
        snapshot: profileSnapshot(meUser as AnyDoc),
      });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        return NextResponse.json(
          { error: "You already applied to this. The owner can see your profile.", applied: true },
          { status: 409 },
        );
      }
      throw error;
    }
    const title = String((post as AnyDoc).title || "your post");
    const applicantName = String((meUser as AnyDoc).name || "A student");
    // Notify both sides in-app; email the owner too (best effort).
    await notify(ownerId, "application", `${applicantName} applied to "${title}" with their profile.`, "/profile#applications", me.id);
    await notify(me.id, "application_sent", `Your application for "${title}" was sent with your profile.`, "/profile#applications", ownerId);
    const owner = await User.findById(ownerId).select("email name companyName emailVerified banned").lean() as AnyDoc | null;
    if (owner?.email && owner.emailVerified && !owner.banned) {
      const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
      await sendEmail(
        owner.email,
        `${applicantName} applied to "${title}" on Talaash`,
        `<div style="font-family:sans-serif"><h2>New application</h2><p><strong>${escapeHtml(applicantName)}</strong> applied to <strong>${escapeHtml(title)}</strong> with their Talaash profile.</p><p><a href="${site}/profile#applications">See applicants on Talaash</a></p></div>`,
      ).catch(() => undefined);
    }
    return NextResponse.json(
      { applied: true, application: serializeApplication(created.toObject()) },
      { status: 201 },
    );
  } catch (error) {
    return serverError(error, "POST /api/applications");
  }
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to see applications.");
    const postId = new URL(request.url).searchParams.get("post_id");
    await connectDb();
    if (postId) {
      if (!isValidId(postId)) {
        return NextResponse.json({ error: "Invalid post." }, { status: 400 });
      }
      const post = await Post.findById(postId).select("authorId").lean() as AnyDoc | null;
      if (!post) return NextResponse.json({ error: "This post could not be found." }, { status: 404 });
      const isOwner = String(post.authorId) === me.id;
      const rows = await Application.find(
        isOwner ? { postId } : { postId, applicantId: me.id },
      )
        .sort({ createdAt: -1 })
        .limit(100)
        .populate("postId", "title postType")
        .lean();
      return NextResponse.json({
        applications: rows.map(serializeApplication),
        application_count: isOwner ? rows.length : undefined,
        applied: rows.some((row: AnyDoc) => String(row.applicantId) === me.id),
      });
    }
    const [received, sent] = await Promise.all([
      Application.find({ ownerId: me.id }).sort({ createdAt: -1 }).limit(100).populate("postId", "title postType").lean(),
      Application.find({ applicantId: me.id }).sort({ createdAt: -1 }).limit(100).populate("postId", "title postType").lean(),
    ]);
    return NextResponse.json({
      received: received.map(serializeApplication),
      sent: sent.map(serializeApplication),
    });
  } catch (error) {
    return serverError(error, "GET /api/applications");
  }
}
