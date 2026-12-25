import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";

// One-time owner profile completion (25 Dec 2026). Guarded by a random
// token whose SHA-256 hash only lives here; route is removed right after
// the single run. Idempotent: gigs/posts are skipped if titles exist.
const TOKEN_HASH = "74f220c814fff9200096211d6008dc3092c301050cb832d438a33cceb0f5f480";

function authorized(request: Request) {
  const token = request.headers.get("x-seed-token") || "";
  const hash = createHash("sha256").update(token).digest();
  const expected = Buffer.from(TOKEN_HASH, "hex");
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

const SKILLS = [
  "Artificial Intelligence", "Machine Learning", "Deep Learning", "Python",
  "OpenCV", "YOLO", "Model Training", "Fine-Tuning", "n8n Automation",
  "AI Chatbots", "Flutter", "Next.js", "TypeScript", "Firebase", "MongoDB",
];
const SERVICES = [
  "AI Chatbot Development", "Business Automation with n8n",
  "ML Model Training", "Computer Vision (OpenCV/YOLO)",
  "Web and Mobile App Development",
];
const PROJECTS = [
  { title: "Talaash — Verified Student Marketplace", description: "LinkedIn-style profiles plus Fiverr-style gigs for Pakistani students: verified identity, opportunities, escrow and AI matching. Live on web and Flutter app.", link: "https://talaash.microx.tech" },
  { title: "Micro X POS — Smart Point of Sale", description: "Point of sale with on-device AI: demand forecasting, FEFO expiry control, udhaar ledger, split payments and smart reordering. Zero dependencies.", link: "https://github.com/aliraza0908/microx-pos" },
  { title: "Voice PC Agent", description: "Voice-controlled PC assistant with safety hardening: web plan view plus a local control script on the user's own laptop.", link: "https://github.com/aliraza0908/voice-pc-agent" },
  { title: "AI Interview Simulator", description: "Mock interviews generated from your CV, with webcam recording and real-time speech analysis for automated feedback.", link: "https://github.com/aliraza0908/AI-Interview-Simulator" },
  { title: "Zero Trust Auditor", description: "Multi-agent AI security auditing platform: five collaborating agents map findings to CWE/OWASP with automated PDF reports.", link: "https://github.com/aliraza0908/zero-trust-auditor" },
];

function pkg(name: string, title: string, description: string, pricePkr: number, deliveryDays: number, revisions: number, features: string[]) {
  return { name, title, description, pricePkr, deliveryDays, revisions, features };
}

const GIGS = [
  {
    title: "I will build an AI chatbot for your business on WhatsApp and web",
    body: "A working AI chatbot trained on your real business data: services, prices and FAQs. It answers customers instantly, captures leads and hands over to you on WhatsApp when a human is needed. Built on your own accounts, with written scope first and a demo before final payment.",
    category: "AI Services", subcategory: "AI Chatbots", price: 10000,
    skills: ["AI Chatbots", "Artificial Intelligence", "n8n Automation"],
    searchTags: ["ai chatbot", "whatsapp bot", "customer support", "lead capture"],
    packages: [
      pkg("Basic", "Starter bot", "One channel, trained on your FAQs and services.", 10000, 7, 2, ["1 channel (web or WhatsApp)", "Trained on your business data", "Lead capture form", "2 revisions"]),
      pkg("Standard", "Business bot", "Web plus WhatsApp, lead alerts and handover.", 25000, 14, 3, ["Web + WhatsApp channels", "Instant lead alerts", "Human handover", "3 revisions"]),
      pkg("Premium", "Complete system", "Chatbot plus automation and reporting.", 50000, 21, 5, ["Everything in Standard", "CRM / sheet automation", "Weekly summary report", "Priority support"]),
    ],
    faqs: [
      { question: "Do I need my own accounts?", answer: "Yes — everything is set up on your own accounts so you own the system. I guide you through each step." },
      { question: "How do we start?", answer: "Written scope first, a small advance, then a working demo on your real data before the balance." },
    ],
    requirements: ["Your services, prices and common customer questions", "Which channel first: website, WhatsApp, or both"],
  },
  {
    title: "I will automate your business workflow with n8n and AI",
    body: "Stop doing the same manual work every day. I connect your tools with n8n and AI: lead follow-ups, order alerts, reports, data entry and notifications — running on your own accounts with clear documentation and handover.",
    category: "AI Services", subcategory: "Automation", price: 10000,
    skills: ["n8n Automation", "Artificial Intelligence", "Python"],
    searchTags: ["n8n", "automation", "workflow", "ai automation"],
    packages: [
      pkg("Basic", "One workflow", "One automated workflow, tested end to end.", 10000, 7, 2, ["1 workflow", "Error alerts", "Handover notes", "2 revisions"]),
      pkg("Standard", "Workflow set", "Up to three connected workflows with AI steps.", 20000, 10, 3, ["Up to 3 workflows", "AI classification / replies", "Dashboard sheet", "3 revisions"]),
      pkg("Premium", "Automation system", "Full automation system with monitoring.", 40000, 14, 5, ["Everything in Standard", "Monitoring and alerts", "Team training call", "Priority support"]),
    ],
    faqs: [
      { question: "Which tools can you connect?", answer: "Google Sheets, Gmail, WhatsApp, CRMs, forms and most tools with an API or webhook." },
    ],
    requirements: ["Describe the manual task step by step", "Which tools you use today"],
  },
  {
    title: "I will train a custom ML or computer vision model on your data",
    body: "Custom machine learning and computer vision models — classification, detection with YOLO/OpenCV, forecasting and fine-tuning — trained on your real data with an honest accuracy report and a working demo you can test before final payment.",
    category: "AI Services", subcategory: "Machine Learning", price: 15000,
    skills: ["Machine Learning", "Deep Learning", "OpenCV", "YOLO", "Python"],
    searchTags: ["machine learning", "computer vision", "yolo", "model training"],
    packages: [
      pkg("Basic", "Proof of concept", "Model trained on your sample data with accuracy report.", 15000, 10, 2, ["Data check and cleaning", "Trained model", "Accuracy report", "2 revisions"]),
      pkg("Standard", "Production model", "Tuned model with API or app integration.", 35000, 21, 3, ["Everything in Basic", "Hyperparameter tuning", "API / app integration", "3 revisions"]),
      pkg("Premium", "Complete AI system", "Model, deployment, monitoring and retraining plan.", 70000, 30, 5, ["Everything in Standard", "Deployment on your server", "Monitoring dashboard", "Retraining plan"]),
    ],
    faqs: [
      { question: "How much data do I need?", answer: "Send what you have — I check it first and tell you honestly if it is enough before you pay for training." },
    ],
    requirements: ["Your dataset or a sample of it", "What decision should the model make"],
  },
];

const POSTS = [
  {
    title: "Talaash is live",
    body: "Talaash is live at talaash.microx.tech — a verified marketplace for Pakistani students: LinkedIn-style profiles, Fiverr-style gigs, scholarships, internships and first jobs, with escrow so payment stays safe. Real data only, no fake counts. Students join free; companies can post opportunities and hire verified talent.",
    skills: ["Artificial Intelligence", "Flutter", "Next.js"],
  },
  {
    title: "Micro X POS: a point of sale with on-device AI",
    body: "We built Micro X POS for Pakistani shops: split payments, udhaar ledger, FEFO expiry control, demand forecasting and smart reordering — the AI runs on the device, no monthly API bill. Open source on GitHub: github.com/aliraza0908/microx-pos",
    skills: ["Machine Learning", "JavaScript"],
  },
  {
    title: "7-day paid AI pilot, on your real data",
    body: "At Micro X we do not sell slide decks. Start with a 7-day fixed-price AI pilot on your real business data: one working system, a one-page report and full handover. If it works, the pilot fee adjusts into the full project. Message me with the one task your team repeats every day.",
    skills: ["AI Chatbots", "n8n Automation", "Machine Learning"],
  },
];

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  await connectDb();
  const student: any = await User.findOne({ role: "Student", institute: /COMSATS/i, name: /Ali/i }).lean();
  const company: any = await User.findOne({ role: "Client", institute: /Microx/i }).lean()
    || await User.findOne({ role: "Client", name: /Ali/i }).lean();
  if (!student) return NextResponse.json({ error: "Student account not found." }, { status: 404 });

  await User.updateOne({ _id: student._id }, {
    $set: {
      name: "Muhammad Ali Raza",
      username: "ali-raza",
      headline: "AI/ML Engineer | Manager at Micro X | Building Talaash for Pakistani students",
      city: "Sahiwal",
      province: "Punjab",
      institute: "COMSATS University Islamabad — Sahiwal Campus",
      degree: "BS Software Engineering",
      cgpa: 3.64,
      bio: "AI/ML engineer and Manager at Micro X, an AI-first software house in Sahiwal. I build AI chatbots, automations, ML models and full products — including Talaash, a verified student marketplace, and Micro X POS with on-device AI. BS Software Engineering student at COMSATS Sahiwal. Real data, written scope, demo-first delivery.",
      workWanted: "AI chatbot and automation projects, ML model training, and product builds for businesses that want working systems, not slide decks.",
      skills: SKILLS,
      services: SERVICES,
      projects: PROJECTS,
      internships: [
        { organization: "Micro X", role: "Manager / AI-ML Engineer", duration: "2026 – Present" },
        { organization: "Dev To Dream (Pvt.) Limited", role: "Artificial Intelligence Intern", duration: "2026" },
      ],
      educationExtra: [
        { school: "COMSATS University Islamabad, Sahiwal Campus", degree: "BS Computer Software Engineering", period: "Oct 2024 – Sep 2028" },
      ],
      featured: [
        { kind: "link", title: "Talaash — live product", url: "https://talaash.microx.tech" },
        { kind: "link", title: "Micro X — AI-first software house", url: "https://microx.tech" },
        { kind: "link", title: "GitHub — aliraza0908", url: "https://github.com/aliraza0908" },
        { kind: "link", title: "Al Akbar Travel & Tours — portfolio sample", url: "https://al-akbar-travels1.vercel.app" },
      ],
      website: "https://microx.tech",
      openTo: ["work", "gigs"],
      phone: "+92 307 1914273",
      showPhone: true,
    },
  });

  let companyUpdated = false;
  if (company) {
    await User.updateOne({ _id: company._id }, {
      $set: {
        name: "Micro X",
        companyName: "Micro X",
        username: "micro-x",
        headline: "AI-first software house — chatbots, automations, ML models",
        city: "Sahiwal",
        province: "Punjab",
        companyType: "Startup",
        industry: "Software / Artificial Intelligence",
        description: "Micro X is an AI-first software house in Sahiwal, Pakistan. We build AI chatbots, workflow automations, ML models and complete products like Talaash and Micro X POS. Written scope first, demo before final payment, everything on the client's own accounts.",
        bio: "AI-first software house in Sahiwal, Pakistan — chatbots, automations, ML models and complete products.",
        skills: SKILLS,
        services: SERVICES,
        projects: PROJECTS,
        website: "https://microx.tech",
        phone: "+92 307 1914273",
        showPhone: true,
        companyStatus: "approved",
      },
    });
    companyUpdated = true;
    await User.updateOne({ _id: student._id }, {
      $set: { affiliations: [{ companyId: company._id, role: "Manager / AI-ML Engineer" }] },
    });
  }

  const created: string[] = [];
  for (const gig of GIGS) {
    const exists = await Post.findOne({ authorId: student._id, postType: "gig", title: gig.title }).lean();
    if (exists) continue;
    await Post.create({ authorId: student._id, postType: "gig", gigStatus: "active", ...gig });
    created.push(`gig: ${gig.title}`);
  }
  for (const post of POSTS) {
    const exists = await Post.findOne({ authorId: student._id, postType: "post", title: post.title }).lean();
    if (exists) continue;
    await Post.create({ authorId: student._id, postType: "post", kind: "post", audience: "anyone", ...post });
    created.push(`post: ${post.title}`);
  }

  return NextResponse.json({
    ok: true,
    student_id: String(student._id),
    company_id: company ? String(company._id) : null,
    company_updated: companyUpdated,
    created,
  });
}
