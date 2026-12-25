
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
const SECRET = "2a0a59df397f7795f97d90985faeb5941130b8b776050e87b535c4e53950f0d4d6c15d4d8387e97b87c9d7c376bc0fb7";
const VIDEO = "https://res.cloudinary.com/iysyi8as/video/upload/v1798221565/unfhsgposwcsqleyrhp4.mp4";
const IMG1 = "https://res.cloudinary.com/iysyi8as/image/upload/v1798221698/nzkdpmrcsc8snuwysfre.png";
const IMG2 = "https://res.cloudinary.com/iysyi8as/image/upload/v1798221699/awmuznurbmwzny9riioo.png";
const IMG3 = "https://res.cloudinary.com/iysyi8as/image/upload/v1798221700/dnnnrnvsjguhruzbntnx.png";
export async function POST(request: Request) {
  if (request.headers.get("x-fix-secret") !== SECRET) return NextResponse.json({ error: "no" }, { status: 401 });
  await connectDb();
  const ali: any = await User.findOne({ username: "ali-raza" });
  const company: any = await User.findOne({ username: "micro-x" });
  if (!ali || !company) return NextResponse.json({ error: "not found" }, { status: 404 });
  // Company distinct from personal: capabilities/services, no personal skill list copy.
  company.skills = ["AI Product Development", "Workflow Automation", "Chatbot Deployment", "ML Solutions", "Web Platforms", "Mobile Apps"];
  company.services = ["AI Chatbot Solutions for Business", "Business Process Automation", "Custom ML and Computer Vision", "Web and Mobile Product Development", "AI Pilot Projects on Real Data"];
  company.headline = "AI-first software house in Sahiwal — chatbots, automations and ML products";
  company.description = "Micro X is an AI-first software house in Sahiwal. We build WhatsApp and web chatbots, n8n automations, ML models on real data, and complete products like Talaash and Micro X POS. Written scope first, demo before final payment.";
  company.bio = company.description;
  if (!company.coverUrl) company.coverUrl = ali.coverUrl;
  await company.save();
  // Featured: video first, then real screenshots/links, deduped by url.
  const featured = [
    { kind: "media", title: "Talaash showcase video", url: "https://talaash.microx.tech", mediaUrl: VIDEO },
    { kind: "media", title: "Talaash live platform", url: "https://talaash.microx.tech", mediaUrl: IMG1 },
    { kind: "media", title: "Talaash gigs marketplace", url: "https://talaash.microx.tech/gigs", mediaUrl: IMG2 },
    { kind: "link", title: "Micro X", url: "https://microx.tech" },
    { kind: "link", title: "GitHub — aliraza0908", url: "https://github.com/aliraza0908" },
  ];
  ali.featured = featured;
  await ali.save();
  // Posts: add images to existing Ali posts without media; create video post once.
  const posts: any[] = await Post.find({ authorId: ali._id, kind: { $in: ["post","article","photo","video"] } }).sort({ createdAt: 1 });
  const imgs = [IMG1, IMG2, IMG3];
  let imgIdx = 0;
  for (const p of posts) {
    if ((!p.media || p.media.length === 0) && imgIdx < imgs.length) {
      p.media = [{ url: imgs[imgIdx++], type: "image", name: "Talaash screenshot" }];
      await p.save();
    }
  }
  let videoPost = posts.find((p: any) => (p.media || []).some((m: any) => String(m.url).includes("unfhsgposwcsqleyrhp4")));
  if (!videoPost) {
    videoPost = await Post.create({ authorId: ali._id, kind: "video",
      body: "Talaash in action — verified student profiles, opportunities, gigs with escrow, and company hiring in one platform. Built in Sahiwal for Pakistani students. Try it live: https://talaash.microx.tech",
      media: [{ url: VIDEO, type: "video", name: "Talaash showcase" }] });
  }
  // Gig covers: posts with packages / gig kind
  const gigs: any[] = await Post.find({ authorId: ali._id, $or: [{ kind: "gig" }, { "packages.0": { $exists: true } }] });
  const covers = [IMG3, IMG2, IMG1];
  for (let i = 0; i < gigs.length; i++) {
    if (!gigs[i].media || gigs[i].media.length === 0) {
      gigs[i].media = [{ url: covers[i % covers.length], type: "image", name: "Service cover" }];
      await gigs[i].save();
    }
  }
  const FINAL = "https://res.cloudinary.com/iysyi8as/video/upload/v1798221856/lui90qbjcdo83icdysbx.mp4";
  let finalPost: any = await Post.findOne({ authorId: ali._id, "media.url": FINAL });
  if (!finalPost) finalPost = await Post.create({ authorId: ali._id, kind: "video", postType: "post",
    body: "Full Talaash walkthrough — how verified students, companies, opportunities and gigs connect in one platform.",
    media: [{ url: FINAL, type: "video", name: "Talaash full walkthrough" }] });
  return NextResponse.json({ finalPost: String(finalPost._id), companySkills: company.skills, companyServices: company.services,
    featured: ali.featured, posts: posts.length, videoPost: String(videoPost._id), gigs: gigs.length,
    gigMedia: gigs.map((g: any) => (g.media || []).length) });
}
