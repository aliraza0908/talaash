import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { normalizeRollNumber, rollNumberError } from "@/lib/limits";
import { instituteError } from "@/lib/profile-options";
import { studentCardUrlError, studentVerification } from "@/lib/server/student-verification";

// Submit / replace / delete your own student card. The card image URL is
// never returned here or on any public profile; only /api/admin sees it.

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const cardInvalid = studentCardUrlError(body.student_card_url);
    if (cardInvalid) return NextResponse.json({ error: cardInvalid }, { status: 400 });
    const rollInvalid = rollNumberError(body.roll_number);
    if (rollInvalid) return NextResponse.json({ error: rollInvalid }, { status: 400 });
    const institute = typeof body.institute === "string" ? body.institute.trim() : "";
    if (institute) {
      const invalid = instituteError(institute);
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }
    await connectDb();
    const user = await User.findById(me.id);
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    if (user.role !== "Student") {
      return NextResponse.json({ error: "Student-card verification is only for student accounts." }, { status: 400 });
    }
    if (studentVerification(user).emailDomainVerified) {
      return NextResponse.json({ error: "Your institute is already verified by your university email." }, { status: 400 });
    }
    user.studentVerificationMethod = "card";
    user.studentVerificationStatus = "pending";
    user.studentCardUrl = String(body.student_card_url).trim();
    user.rollNumber = normalizeRollNumber(body.roll_number);
    if (institute) user.institute = institute;
    user.studentCardSubmittedAt = new Date();
    user.studentCardReviewedAt = null;
    user.studentCardRejectionReason = undefined;
    await user.save();
    return NextResponse.json({
      ok: true,
      student_verification_status: "pending",
      message: "Student card submitted. An admin will review it; you can browse Talaash meanwhile.",
    });
  } catch (error) {
    return serverError(error, "POST /api/student-verification");
  }
}

export async function DELETE() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const user = await User.findById(me.id);
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    if (!user.studentCardUrl) {
      return NextResponse.json({ error: "No student card photo is stored on your account." }, { status: 400 });
    }
    const wasPending = user.studentVerificationStatus === "pending";
    user.studentCardUrl = undefined;
    if (wasPending) {
      // Deleting a pending card withdraws the application.
      user.studentVerificationStatus = "rejected";
      user.studentCardRejectionReason = "You deleted the card photo before review. Upload it again to restart verification.";
      user.studentCardReviewedAt = new Date();
    }
    await user.save();
    return NextResponse.json({
      ok: true,
      student_verification_status: user.studentVerificationStatus,
      message: wasPending
        ? "Card photo deleted and verification withdrawn."
        : "Card photo deleted from your account.",
    });
  } catch (error) {
    return serverError(error, "DELETE /api/student-verification");
  }
}
