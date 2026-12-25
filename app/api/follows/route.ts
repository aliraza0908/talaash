import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Follow, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { verificationGate } from "@/lib/server/student-verification";
import { notify } from "@/lib/server/notify";

// Follow a Client page. Followers get a notification (in-app + email)
// whenever that client publishes a post, gig, project or request.

async function followState(meId: string | null, targetId: string) {
  const [followerCount, followingCount, mine, followers] = await Promise.all([
    Follow.countDocuments({ followingId: targetId }),
    Follow.countDocuments({ followerId: targetId }),
    meId ? Follow.findOne({ followerId: meId, followingId: targetId }).select("muted").lean() : null,
    Follow.find({ followingId: targetId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("followerId", "name role avatarUrl institute companyName city")
      .lean(),
  ]);
  return {
    follower_count: followerCount,
    following_count: followingCount,
    is_following: Boolean(mine),
    muted: Boolean((mine as any)?.muted),
    followers: followers
      .map((row: Record<string, any>) => row.followerId)
      .filter((user: Record<string, any> | null) => user && user._id)
      .map((user: Record<string, any>) => ({
        id: String(user._id),
        name: user.name,
        role: user.role,
        avatar_url: user.avatarUrl || null,
        institute: user.institute || null,
        company_name: user.companyName || null,
        city: user.city || null,
      })),
  };
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to see followers.");
    const targetId = new URL(request.url).searchParams.get("user") || me.id;
    if (!isValidId(targetId)) {
      return NextResponse.json({ error: "Invalid user." }, { status: 400 });
    }
    await connectDb();
    return NextResponse.json(await followState(me.id, targetId));
  } catch (error) {
    return serverError(error, "GET /api/follows");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to follow.");
    const gate = await verificationGate(me.id);
    if (gate) return gate;
    const body = await readJson(request);
    const targetId = String(body.user_id || body.following_id || "");
    if (!isValidId(targetId)) {
      return NextResponse.json({ error: "Invalid user." }, { status: 400 });
    }
    if (targetId === me.id) {
      return NextResponse.json({ error: "You cannot follow yourself." }, { status: 400 });
    }
    await connectDb();
    const target = await User.findById(targetId)
      .select("name role companyName banned emailVerified")
      .lean();
    if (!target || target.banned || !target.emailVerified) {
      return NextResponse.json({ error: "This page is not available." }, { status: 404 });
    }
    if (target.role !== "Client") {
      return NextResponse.json(
        { error: "Only client pages can be followed. Use Connect for people." },
        { status: 400 },
      );
    }
    const existing = await Follow.exists({ followerId: me.id, followingId: targetId });
    if (!existing) {
      await Follow.create({ followerId: me.id, followingId: targetId });
      const meUser = await User.findById(me.id).select("name").lean();
      await notify(
        targetId,
        "follow",
        `${meUser?.name || "Someone"} started following your page.`,
        `/u/${me.id}`,
        me.id,
      );
    }
    return NextResponse.json(await followState(me.id, targetId), {
      status: existing ? 200 : 201,
    });
  } catch (error) {
    return serverError(error, "POST /api/follows");
  }
}

export async function DELETE(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to unfollow.");
    const targetId =
      new URL(request.url).searchParams.get("user") ||
      String((await readJson(request)).user_id || "");
    if (!isValidId(targetId)) {
      return NextResponse.json({ error: "Invalid user." }, { status: 400 });
    }
    await connectDb();
    await Follow.deleteOne({ followerId: me.id, followingId: targetId });
    return NextResponse.json(await followState(me.id, targetId));
  } catch (error) {
    return serverError(error, "DELETE /api/follows");
  }
}

// Mute/unmute a followed client's post notifications.
export async function PATCH(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in first.");
    const body = await readJson(request);
    const targetId = String(body.user_id || body.following_id || "");
    if (!isValidId(targetId)) return NextResponse.json({ error: "Invalid user." }, { status: 400 });
    await connectDb();
    const row = await Follow.findOneAndUpdate({ followerId: me.id, followingId: targetId }, { muted: Boolean(body.muted) }, { new: true });
    if (!row) return NextResponse.json({ error: "You do not follow this page." }, { status: 404 });
    return NextResponse.json({ ok: true, muted: row.muted });
  } catch (error) { return serverError(error, "PATCH /api/follows"); }
}
