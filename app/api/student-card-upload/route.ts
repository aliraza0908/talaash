import { NextResponse } from "next/server";
import crypto from "crypto";
import { connectDb } from "@/lib/server/db";
import { PrivateUpload } from "@/lib/server/models";
import { detectImageType, hashToken } from "@/lib/server/private-card";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { serverError } from "@/lib/server/http";

// Student-card photo goes to PRIVATE storage (MongoDB bytes), never a
// public Cloudinary URL. Returns an id + one-time claim token; the photo
// is only ever served to an admin. Unclaimed uploads auto-delete in 24h.
export async function POST(request: Request) {
  try {
    const limited = rateLimit(`card-upload:${clientIp(request)}`, 10, 60 * 60 * 1000);
    if (limited) return limited;
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose your student card photo." }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Student card photo must be under 5 MB." }, { status: 400 });
    const buf = Buffer.from(await file.arrayBuffer());
    const type = detectImageType(buf);
    if (!type) return NextResponse.json({ error: "Student card must be a JPG, PNG or WebP photo." }, { status: 400 });
    const token = crypto.randomBytes(32).toString("hex");
    await connectDb();
    const row = await PrivateUpload.create({
      data: buf, contentType: type, tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    return NextResponse.json({ upload_id: String(row._id), token });
  } catch (error) { return serverError(error, "POST /api/student-card-upload"); }
}
