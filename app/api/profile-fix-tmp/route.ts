
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { isProfileComplete, profileChecklist } from "@/lib/retention";
export async function POST(request: Request) {
  if (request.headers.get("x-fix-secret") !== "9aef68da70b97faef22eac3af43a15ef5f831521573f66db882401b439435563b05a3f1aa65b74678b2cd07045ad5125") return NextResponse.json({ error: "no" }, { status: 401 });
  await connectDb();
  const company: any = await User.findOne({ username: "micro-x" });
  company.avatarUrl = "https://res.cloudinary.com/iysyi8as/image/upload/v1798222298/gwyov60fv7p58wfepsns.jpg";
  await company.save();
  const ali: any = await User.findOne({ username: "ali-raza" }).lean();
  const comp: any = await User.findOne({ username: "micro-x" }).lean();
  return NextResponse.json({ aliChecklist: profileChecklist(ali), aliComplete: isProfileComplete(ali),
    companyChecklist: profileChecklist(comp), companyComplete: isProfileComplete(comp),
    ali: { cover: ali.coverUrl, featured: (ali.featured||[]).length, projects: (ali.projects||[]).length, services: ali.services, phone: ali.phone, showPhone: ali.showPhone },
    company: { avatar: comp.avatarUrl, skills: comp.skills, services: comp.services } });
}
