import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { PendingMedia, Post, PrivateUpload } from "@/lib/server/models";
import { sendDueDigests } from "@/lib/server/retention-notify";
import { sendDeadlineReminders } from "@/lib/server/deadline-reminders";

// Orphan cleanup: unclaimed private card uploads expire by TTL; tracked
// public media not attached to any post after 24h is listed and, when a
// Cloudinary API secret is configured, destroyed. Guarded by CRON_SECRET.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  await connectDb();
  const expiredCards = await PrivateUpload.deleteMany({ claimedBy: null, expiresAt: { $lt: new Date() } });
  const stale = await PendingMedia.find({ expiresAt: { $lt: new Date() } }).limit(200).lean();
  let destroyed = 0;
  for (const row of stale as any[]) {
    const used = await Post.exists({ "media.url": row.url });
    if (used) { await PendingMedia.deleteOne({ _id: row._id }); continue; }
    if (process.env.CLOUDINARY_API_SECRET && process.env.CLOUDINARY_API_KEY) {
      try {
        const crypto = await import("crypto");
        const publicId = decodeURIComponent(new URL(row.url).pathname.split("/upload/")[1]?.replace(/^v\d+\//, "").replace(/\.[a-z0-9]+$/i, "") || "");
        const ts = Math.floor(Date.now() / 1000);
        const sig = crypto.createHash("sha1").update(`public_id=${publicId}&timestamp=${ts}${process.env.CLOUDINARY_API_SECRET}`).digest("hex");
        const form = new FormData();
        form.append("public_id", publicId); form.append("timestamp", String(ts));
        form.append("api_key", process.env.CLOUDINARY_API_KEY); form.append("signature", sig);
        const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "iysyi8as";
        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/destroy`, { method: "POST", body: form });
        if (res.ok) destroyed++;
      } catch {}
    }
    await PendingMedia.deleteOne({ _id: row._id });
  }
  // Daily email digest rides this daily cron (cron slots are limited);
  // a digest failure must not fail cleanup.
  const deadlineReminders = await sendDeadlineReminders().catch((error) => { console.error("[cron] deadline reminders failed", error); return null; });
  const digest = await sendDueDigests().catch((error) => { console.error("[cron] digest failed", error); return null; });
  return NextResponse.json({ ok: true, expired_cards_deleted: expiredCards.deletedCount, stale_media_checked: stale.length, cloudinary_destroyed: destroyed, digest, deadline_reminders: deadlineReminders, note: process.env.CLOUDINARY_API_SECRET ? undefined : "Set CLOUDINARY_API_KEY/SECRET to destroy orphan public media; tracking records cleaned regardless." });
}
