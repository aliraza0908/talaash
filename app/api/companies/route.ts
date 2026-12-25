import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Follow, User } from "@/lib/server/models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";
import { escapeRegex } from "@/lib/server/serialize";
import { LIMITS } from "@/lib/limits";

// Discover company pages. A company page is a Client account presented
// as a company: name, business type, industry, city, description, logo,
// posts/gigs, real follower count and real people count.

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to discover companies.");
    const params = new URL(request.url).searchParams;
    const q = (params.get("q") || "").trim();
    const city = (params.get("city") || "").trim();
    const industry = (params.get("industry") || "").trim();
    for (const value of [q, city, industry]) {
      if (value.length > LIMITS.search) {
        return NextResponse.json({ error: `Search is too long (${LIMITS.search} characters max).` }, { status: 400 });
      }
    }
    await connectDb();
    const query: Record<string, unknown> = {
      role: "Client",
      emailVerified: { $ne: null },
      banned: { $ne: true },
    };
    if (q) {
      const pattern = new RegExp(escapeRegex(q), "i");
      query.$or = [{ companyName: pattern }, { name: pattern }, { industry: pattern }, { city: pattern }, { description: pattern }];
    }
    if (city) query.city = new RegExp(escapeRegex(city), "i");
    if (industry) query.industry = industry;

    const companies = await User.find(query)
      .select("name avatarUrl companyName companyType industry city description")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const ids = companies.map((row: Record<string, unknown>) => row._id);

    const [followRows, myFollows, peopleRows] = await Promise.all([
      Follow.aggregate([
        { $match: { followingId: { $in: ids } } },
        { $group: { _id: "$followingId", count: { $sum: 1 } } },
      ]),
      Follow.find({ followerId: me.id }).select("followingId").lean(),
      User.aggregate([
        { $match: { "affiliations.companyId": { $in: ids }, emailVerified: { $ne: null }, banned: { $ne: true } } },
        { $unwind: "$affiliations" },
        { $match: { "affiliations.companyId": { $in: ids } } },
        { $group: { _id: "$affiliations.companyId", count: { $sum: 1 } } },
      ]),
    ]);
    const followerCounts = new Map(followRows.map((r: Record<string, unknown>) => [String(r._id), Number(r.count) || 0]));
    const peopleCounts = new Map(peopleRows.map((r: Record<string, unknown>) => [String(r._id), Number(r.count) || 0]));
    const followingIds = new Set(myFollows.map((r: { followingId: unknown }) => String(r.followingId)));

    return NextResponse.json({
      companies: companies.map((company: Record<string, unknown>) => ({
        id: String(company._id),
        name: company.name,
        company_name: company.companyName || company.name,
        company_type: company.companyType || null,
        industry: company.industry || null,
        city: company.city || null,
        description: company.description || null,
        avatar_url: company.avatarUrl || null,
        follower_count: followerCounts.get(String(company._id)) || 0,
        people_count: peopleCounts.get(String(company._id)) || 0,
        is_following: followingIds.has(String(company._id)),
        is_own: String(company._id) === me.id,
      })),
    });
  } catch (error) {
    return serverError(error, "GET /api/companies");
  }
}
