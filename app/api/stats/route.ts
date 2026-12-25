import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";

// Real homepage counters from MongoDB. No hardcoded numbers: if the
// database cannot be reached the homepage hides the stats row instead
// of showing invented figures.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectDb();
    const [verifiedMembers, students, gigsProjects, skillRows] =
      await Promise.all([
        User.countDocuments({ emailVerified: { $ne: null }, banned: { $ne: true } }),
        User.countDocuments({
          emailVerified: { $ne: null },
          banned: { $ne: true },
          role: "Student",
        }),
        Post.countDocuments({ postType: { $in: ["gig", "project", "request"] } }),
        User.aggregate([
          { $match: { emailVerified: { $ne: null }, banned: { $ne: true } } },
          { $unwind: "$skills" },
          { $group: { _id: { $toLower: { $trim: { input: "$skills" } } } } },
          { $match: { _id: { $ne: "" } } },
          { $count: "total" },
        ]),
      ]);
    return NextResponse.json(
      {
        verified_members: verifiedMembers,
        students,
        gigs_projects: gigsProjects,
        skills_listed: skillRows[0]?.total ?? 0,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  } catch (error) {
    console.error("[api] GET /api/stats failed", error);
    return NextResponse.json(
      { error: "Stats are unavailable right now." },
      { status: 503 },
    );
  }
}
