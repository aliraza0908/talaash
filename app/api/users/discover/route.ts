import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, User } from "@/lib/server/models";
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
      emailVerified: { $ne: null },
      banned: { $ne: true },
      // Card students appear only after admin approval.
      studentVerificationStatus: { $nin: ["pending", "rejected"] },
    })
      .select("name role avatarUrl verified institute city skills companyName companyType industry")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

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
          company_name: user.companyName || null,
          company_type: user.companyType || null,
          industry: user.industry || null,
          city: user.city || null,
          skills: user.skills || [],
          connection_status: status,
          connection_id: status === "none" ? null : relation?.id || null,
        };
      }),
    });
  } catch (error) {
    return serverError(error, "GET /api/users/discover");
  }
}
