import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, Follow, User } from "@/lib/server/models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";

type ConnectionStatus = "none" | "pending_sent" | "pending_received" | "accepted";

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();

    // Exclude self, banned, and email-unverified accounts.
    const users = await User.find({
      _id: { $ne: me.id },
      role: { $in: ["Student", "Client"] },
      emailVerified: { $ne: null },
      banned: { $ne: true },
      // Card students appear only after admin approval.
      studentVerificationStatus: { $nin: ["pending", "rejected"] },
    })
      .select("name role avatarUrl verified institute degree semester cgpa city skills companyName companyType industry headline username createdAt birthdayMonth birthdayDay showBirthday roleChangeAt roleChangeLabel lastActiveAt")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const [followRows, myFollows] = await Promise.all([
      Follow.aggregate([
        { $match: { followingId: { $in: users.map((u: Record<string, unknown>) => u._id) } } },
        { $group: { _id: "$followingId", count: { $sum: 1 } } },
      ]),
      Follow.find({ followerId: me.id }).select("followingId").lean(),
    ]);
    const followerCounts = new Map(followRows.map((r: Record<string, unknown>) => [String(r._id), Number(r.count) || 0]));
    const followingIds = new Set(myFollows.map((r: { followingId: unknown }) => String(r.followingId)));

    const connections = await Connection.find({
      $or: [{ requesterId: me.id }, { receiverId: me.id }],
    }).lean();

    const byOther = new Map<string, { status: ConnectionStatus; id: string }>();
    for (const connection of connections) {
      const requester = String(connection.requesterId);
      const receiver = String(connection.receiverId);
      const otherId = requester === me.id ? receiver : requester;
      let status: ConnectionStatus = "none";
      if (connection.status === "accepted") status = "accepted";
      else if (connection.status === "pending") {
        status = requester === me.id ? "pending_sent" : "pending_received";
      }
      // A declined record reads as "none" so the person can be re-requested;
      // an accepted/pending record in either direction wins over declined.
      const existing = byOther.get(otherId);
      if (!existing || (existing.status === "none" && status !== "none")) {
        byOther.set(otherId, { status, id: String(connection._id) });
      }
    }

    return NextResponse.json({
      users: users.map((user: Record<string, unknown>) => {
        const relation = byOther.get(String(user._id));
        const status = relation?.status || "none";
        return {
          id: String(user._id),
          name: user.name,
          role: user.role,
          avatar_url: user.avatarUrl || null,
          verified: Boolean(user.verified),
          institute: user.institute || null,
          degree: user.degree || null,
          semester: user.semester || null,
          cgpa: typeof user.cgpa === "number" ? user.cgpa : null,
          company_name: user.companyName || null,
          company_type: user.companyType || null,
          industry: user.industry || null,
          city: user.city || null,
          skills: user.skills || [],
          follower_count: followerCounts.get(String(user._id)) || 0,
          is_following: followingIds.has(String(user._id)),
          connection_status: status,
          connection_id: status === "none" ? null : relation?.id || null,
          headline: user.headline || null, username: user.username || null,
          joined_at: user.createdAt ? new Date(user.createdAt as string).toISOString() : null,
          birthday_month: user.showBirthday ? (user.birthdayMonth ?? null) : null,
          birthday_day: user.showBirthday ? (user.birthdayDay ?? null) : null,
          role_change_at: user.roleChangeAt ? new Date(user.roleChangeAt as string).toISOString() : null,
          role_change_label: user.roleChangeLabel || null,
          last_active_at: user.lastActiveAt ? new Date(user.lastActiveAt as string).toISOString() : null,
        };
      }),
    });
  } catch (error) {
    return serverError(error, "GET /api/users/discover");
  }
}
