import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";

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
    verified: Boolean(user.verified),
  };
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const viewedId = new URL(request.url).searchParams.get("user") || me.id;
    if (!isValidId(viewedId)) {
      return NextResponse.json({ error: "Invalid profile." }, { status: 400 });
    }
    await connectDb();
    const user = await User.findById(viewedId).lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, viewedId === me.id),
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
    for (const [key, field] of [
      ["name", "name"],
      ["institute", "institute"],
      ["degree", "degree"],
      ["semester", "semester"],
      ["city", "city"],
      ["bio", "bio"],
      ["work_wanted", "workWanted"],
      ["avatar_url", "avatarUrl"],
    ] as const) {
      if (typeof body[key] === "string") patch[field] = body[key].trim() || null;
    }
    if (Array.isArray(body.skills)) {
      patch.skills = body.skills.filter((s: unknown) => typeof s === "string");
    }
    if (patch.name === null) {
      return NextResponse.json({ error: "Your name cannot be empty." }, { status: 400 });
    }
    await connectDb();
    const user = await User.findByIdAndUpdate(me.id, patch, { new: true }).lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, true),
    });
  } catch (error) {
    return serverError(error, "PATCH /api/profile");
  }
}
