export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Opportunity, User } from "@/lib/server/models";
import { sendTemplated } from "@/lib/server/email";
import { weeklyOpportunitiesEmail } from "@/lib/server/email-templates";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectDb();
  const since = new Date(Date.now() - 7 * 864e5);
  const opps = await Opportunity.find({ status: "approved", deadline: { $gt: new Date() }, createdAt: { $gte: since } })
    .sort({ deadline: 1 }).limit(20).lean();
  if (!opps.length) return NextResponse.json({ ok: true, sent: 0, opportunities: 0 });
  const users = await User.find({ weeklyDigest: true, emailVerified: { $ne: null }, banned: { $ne: true } })
    .select("email name skills").limit(200).lean();
  let sent = 0;
  for (const u of users as any[]) {
    const mine = opps.filter((o: any) => !(u.skills || []).length ||
      (u.skills || []).some((sk: string) => `${o.title} ${o.description}`.toLowerCase().includes(String(sk).toLowerCase())));
    const list = (mine.length ? mine : opps).slice(0, 10);
    const r = await sendTemplated(u.email, weeklyOpportunitiesEmail(u.name || null, list)).catch(() => ({ sent: false }));
    if ((r as any)?.sent) sent++;
  }
  return NextResponse.json({ ok: true, sent, opportunities: opps.length });
}
