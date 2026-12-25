import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { PendingMedia } from "@/lib/server/models";
import { getAuthUser, readJson, serverError } from "@/lib/server/http";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

// Track a public-media upload until a post claims it; unclaimed after
// 24h it becomes an orphan the cleanup job removes.
export async function POST(request: Request) {
  try {
    const limited = rateLimit(`track:${clientIp(request)}`, 60, 60 * 60 * 1000);
    if (limited) return limited;
    const me = await getAuthUser();
    const body = await readJson(request);
    const url = String(body.url || "");
    if (!url.startsWith("https://res.cloudinary.com/")) return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
    await connectDb();
    await PendingMedia.updateOne({ url }, { url, userId: me?.id || null, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) }, { upsert: true });
    return NextResponse.json({ ok: true });
  } catch (error) { return serverError(error, "POST /api/uploads/track"); }
}
