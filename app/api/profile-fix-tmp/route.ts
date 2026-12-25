
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
const SECRET = "2a0a59df397f7795f97d90985faeb5941130b8b776050e87b535c4e53950f0d4d6c15d4d8387e97b87c9d7c376bc0fb7";
export async function POST(request: Request) {
  if (request.headers.get("x-fix-secret") !== SECRET) return NextResponse.json({ error: "no" }, { status: 401 });
  await connectDb();
  const user: any = await User.findOne({ username: "ali-raza" });
  if (!user) return NextResponse.json({ error: "not found" }, { status: 404 });
  const before = { coverUrl: user.coverUrl || null, phone: user.phone || null, showPhone: user.showPhone, website: user.website || null,
    educationExtra: user.educationExtra, internships: user.internships, affiliations: user.affiliations,
    headline: user.headline, verified: user.verified, emailVerified: Boolean(user.emailVerified),
    studentVerificationMethod: user.studentVerificationMethod, studentVerificationStatus: user.studentVerificationStatus };
  // Dedupe education: institute/degree already shown once; drop COMSATS extra entry.
  user.educationExtra = (user.educationExtra || []).filter((e: any) => !/comsats/i.test(String(e.school || "")));
  // Dedupe experience: affiliation already shows Manager at Micro X; drop Micro X internship entry.
  user.internships = (user.internships || []).filter((i: any) => !/micro\s*x/i.test(String(i.organization || "")));
  // Single Manager title in affiliation.
  user.affiliations = (user.affiliations || []).map((a: any) => ({ companyId: a.companyId, role: "Manager" }));
  user.headline = "AI/ML Engineer | Manager at Micro X | Building Talaash for Pakistani students";
  if (!user.coverUrl) user.coverUrl = "https://res.cloudinary.com/iysyi8as/image/upload/v1798221407/iemp2nq6fcqxrjk1hhtn.jpg";
  if (!user.phone) user.phone = "+92 307 1914273";
  user.showPhone = true;
  if (!user.website) user.website = "https://microx.tech";
  await user.save();
  return NextResponse.json({ before, after: { coverUrl: user.coverUrl, phone: user.phone, showPhone: user.showPhone, website: user.website,
    educationExtra: user.educationExtra, internships: user.internships, affiliations: user.affiliations, headline: user.headline } });
}
