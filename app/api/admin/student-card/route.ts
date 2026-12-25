import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { PrivateUpload, User } from "@/lib/server/models";
import { auditAdmin, requireAdmin } from "@/lib/server/admin-audit";
import { detectImageType, hashToken } from "@/lib/server/private-card";
import crypto from "crypto";

// Admin-only student-card image. No public URL exists: bytes are served
// here after a live admin check, with no-store caching. Legacy Cloudinary
// card URLs are migrated into private storage on first admin view and the
// public URL is cleared from the user record.
export async function GET(request: Request) {
  const { actor, error } = await requireAdmin();
  if (error || !actor) return error;
  await connectDb();
  const userId = new URL(request.url).searchParams.get("user_id") || "";
  const user = await User.findById(userId).select("studentCardUploadId studentCardUrl");
  if (!user) return NextResponse.json({ error: "Not found." }, { status: 404 });
  let row = user.studentCardUploadId ? await PrivateUpload.findById(user.studentCardUploadId) : null;
  if (!row && user.studentCardUrl) {
    try {
      const res = await fetch(user.studentCardUrl);
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const type = detectImageType(buf);
        if (type && buf.length <= 5 * 1024 * 1024) {
          row = await PrivateUpload.create({ data: buf, contentType: type, tokenHash: hashToken(crypto.randomBytes(32).toString("hex")), claimedBy: user._id, expiresAt: null });
          user.studentCardUploadId = row._id; user.studentCardUrl = undefined; await user.save();
        }
      }
    } catch {}
  }
  if (!row) return NextResponse.json({ error: "No card photo stored." }, { status: 404 });
  await auditAdmin(actor, "admin.student_card.view", {
    targetType: "user", targetId: String(user._id), request,
  });
  return new NextResponse(row.data, { headers: { "Content-Type": row.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
