export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Opportunity, User } from "@/lib/server/models";
import { sendEmail } from "@/lib/server/email";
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
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
  let sent = 0;
  for (const u of users as any[]) {
    const mine = opps.filter((o: any) => !(u.skills || []).length ||
      (u.skills || []).some((sk: string) => `${o.title} ${o.description}`.toLowerCase().includes(String(sk).toLowerCase())));
    const list = (mine.length ? mine : opps).slice(0, 10);
    const html = `<div style="font-family:sans-serif"><h2>New opportunities on Talaash this week</h2><ul>${list.map((o: any) => `<li><strong>${o.title}</strong> (${o.type}) — deadline ${new Date(o.deadline).toLocaleDateString()}</li>`).join("")}</ul><p><a href="${site}/opportunities">Apply with your profile</a></p><p style="color:#666;font-size:12px">You turned on weekly matching opportunities in your Talaash profile. Turn it off there anytime.</p></div>`;
    const r = await sendEmail(u.email, "New matching opportunities on Talaash", html).catch(() => ({ sent: false }));
    if ((r as any)?.sent) sent++;
  }
  return NextResponse.json({ ok: true, sent, opportunities: opps.length });
}
