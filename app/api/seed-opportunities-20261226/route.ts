import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Opportunity, User } from "@/lib/server/models";
import { adminEmails } from "@/lib/server/admin";
import { notifyMatchingStudents } from "@/lib/server/notify";

// One-time seed route (26 Dec 2026, Ali's order). Removed right after use.
const TOKEN = "40990026ce03bdf3d1a05724ed5b8f93e73c94be06425dd2";

const SEEDS = [
  {
    type: "scholarship",
    title: "HEC Undergraduate Semester Exchange Programme (USEP) — Batch 1",
    organization: "Higher Education Commission (HEC), Pakistan",
    deadline: "2026-12-31T23:59:00+05:00",
    externalUrl: "https://scholarship.hec.gov.pk",
    sourceUrl: "https://www.hec.gov.pk/english/scholarshipsgrants/CAFC/Pages/USEP.aspx",
    eligibility: { gender: "all", minCgpa: 2.5, minSemester: 3, maxSemester: 6 },
    description:
      "160 semester-exchange scholarships for Pakistani and AJK undergraduates under the Allama Muhammad Iqbal Scholarships: 100 global seats and 60 for Central Asian countries. Spend one semester at a foreign university.\n\nWho can apply: full-time undergraduates in semester 3–6 with at least 2 semesters completed and CGPA 2.5 or above.\n\nHow to apply: online only at scholarship.hec.gov.pk. A host-university acceptance letter and NOC can take time, so start today — do not wait for the last day.\n\nDeadline: 31 December 2026. Verified on 26 December 2026. Never pay any agent for this scholarship.",
  },
  {
    type: "internship",
    title: "PLRA Paid Internship Programme 2026 — Fresh IT/CS/AI Graduates, Lahore",
    organization: "Punjab Land Records Authority (PLRA)",
    deadline: "2026-12-31T23:59:00+05:00",
    stipendPkr: 50000,
    externalUrl: "https://propakistani.pk/2026/12/17/punjab-announces-internship-program-with-stipend-of-up-to-rs-50000/",
    sourceUrl: "https://propakistani.pk/2026/12/17/punjab-announces-internship-program-with-stipend-of-up-to-rs-50000/",
    eligibility: { gender: "all" },
    description:
      "10 paid intern positions at PLRA Head Office, Lahore. Monthly stipend up to Rs. 50,000. Initial duration 3 months, extendable to 12 months. A completion certificate is issued; the internship does not guarantee permanent employment.\n\nWho can apply: fresh graduates with a BS (Honours) in IT, Computer Science, Artificial Intelligence or a related field, degree completed within the last 12 months.\n\nHow to apply: physical submission only — send your application form, CV and academic transcripts by TCS courier or deliver by hand to PLRA Head Office, 2-KM Main Multan Road, Opposite DHA EME Society, Lahore. Courier early; do not wait for the last day.\n\nDeadline: 31 December 2026. Verified on 26 December 2026. Never pay for an internship.",
  },
  {
    type: "scholarship",
    title: "SAARC Scholarships at Bangladesh University of Professionals (BUP) 2026–27",
    organization: "Bangladesh University of Professionals (BUP)",
    deadline: "2026-12-31T23:59:00+06:00",
    externalUrl: "https://internationalstudents.bup.edu.bd/",
    sourceUrl: "https://www.hec.gov.pk/english/HECAnnouncements/Pages/SAARC-Scholarship.aspx",
    eligibility: { gender: "all" },
    description:
      "BUP has announced 4 seats for Pakistan with an 80% tuition fee waiver (tuition reduced to US$180 per semester) for the 2026–27 session. Classes commence 31 January 2027. Faculties include Business Studies, Science & Technology (CSE, Cyber Security, Data Science, ICT), Arts & Social Science, Security & Strategic Studies and Pharmacy.\n\nPlease read this carefully: this is a partial waiver, not a fully funded scholarship. Remaining tuition, accommodation (about US$30–40/month), food (about US$50–60/month) and travel are the student's own cost. HEC is only advertising this opportunity; apply directly to BUP.\n\nHow to apply: directly to BUP via internationalstudents.bup.edu.bd.\n\nDeadline: 31 December 2026. Verified on the official HEC announcement on 26 December 2026.",
  },
  {
    type: "scholarship",
    title: "Chinese Government Scholarship through HEC 2027–28 (61 Seats)",
    organization: "Higher Education Commission (HEC), Pakistan",
    deadline: "2027-01-05T16:00:00+05:00",
    externalUrl: "https://scholarship.hec.gov.pk",
    sourceUrl: "https://www.hec.gov.pk/english/scholarshipsgrants/lao/CGSP/Pages/default.aspx",
    eligibility: { gender: "all" },
    description:
      "61 fully funded places for Pakistani and AJK applicants: 25 Bachelor's, 21 Master's and 15 PhD, at Chinese universities.\n\nImportant: a valid USAT score (Bachelor's) or HAT score (Master's/PhD) of at least 50/100 is required. Registration for the December test has already closed, so only applicants who already hold a valid score can apply in this round. Bachelor's applicants also need a CSCA report.\n\nHow to apply: both portals are mandatory — scholarship.hec.gov.pk AND the CSC portal (campuschina.org) with Program Category Type A and Agency Number 5861.\n\nDeadline: 5 January 2027, 4:00 PM Pakistan time. Verified on 26 December 2026.",
  },
  {
    type: "internship",
    title: "Vienna BioCenter Summer School 2027 — Open Program (Research Internship)",
    organization: "Vienna BioCenter, Austria",
    deadline: "2027-01-11T23:00:00+01:00",
    externalUrl: "https://training.vbc.ac.at/how-to-apply/",
    sourceUrl: "https://training.vbc.ac.at/how-to-apply/",
    eligibility: { gender: "all", minSemester: 5 },
    description:
      "A summer research internship (1 July – 31 August 2027, full attendance required) at one of Europe's leading life-science campuses, open to students worldwide with no country restriction.\n\nWho can apply: undergraduate and early Master's students who will have completed at least 2 full years of university study before 30 June 2027 and are still enrolled when the program starts. Your degree must be in a life science or directly related field (molecular biology, biochemistry, genetics, bioinformatics, computational biology and similar). Computational/AI applicants are eligible if their work connects to molecular or cellular biology. At least 3 months of laboratory or research experience is required.\n\nHow to apply: the application has two parts and both are mandatory — the online form and a downloadable PDF you complete and upload. Start at training.vbc.ac.at/how-to-apply.\n\nDeadline: 11 January 2027, 23:00 CET. Verified on the official page on 26 December 2026.",
  },
  {
    type: "scholarship",
    title: "Stipendium Hungaricum Scholarship 2027–28 through HEC (Hungary)",
    organization: "Higher Education Commission (HEC), Pakistan",
    deadline: "2027-01-15T16:00:00+05:00",
    externalUrl: "https://scholarship.hec.gov.pk",
    sourceUrl: "https://www.hec.gov.pk/english/scholarshipsgrants/lao/SHSP/Pages/default.aspx",
    eligibility: { gender: "all" },
    description:
      "Fully funded study in Hungary for Pakistani and AJK nationals: Bachelor's, one-tier Master's, Master's and PhD programmes.\n\nHow to apply: both portals are mandatory — apply.stipendiumhungaricum.hu (choose Pakistan as your sending partner) AND scholarship.hec.gov.pk. Use identical name spelling and identity details on both.\n\nDeadline — read carefully: HEC's deadline is 15 January 2027, 4:00 PM Pakistan time. The Hungarian portal was extended to 1 February 2027, but an HEC extension has not been announced, so treat 15 January 4:00 PM PKT as your real deadline. Aptitude tests (USAT/HAT) are expected in January–February 2027.\n\nVerified on 26 December 2026.",
  },
];

export async function POST(request: Request) {
  if (request.headers.get("x-seed-token") !== TOKEN)
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  await connectDb();
  const emails = adminEmails();
  const admin = await User.findOne({ email: { $in: emails } }).lean() as { _id: unknown } | null;
  if (!admin) return NextResponse.json({ error: "Admin account not found." }, { status: 500 });
  const results: string[] = [];
  for (const seed of SEEDS) {
    const exists = await Opportunity.findOne({ title: seed.title }).lean();
    if (exists) { results.push(`skipped (exists): ${seed.title}`); continue; }
    const opp = await Opportunity.create({
      posterId: admin._id,
      type: seed.type,
      title: seed.title,
      description: seed.description,
      organization: seed.organization,
      deadline: new Date(seed.deadline),
      feePkr: 0,
      stipendPkr: (seed as { stipendPkr?: number }).stipendPkr,
      externalUrl: seed.externalUrl,
      sourceUrl: seed.sourceUrl,
      verifiedAt: new Date(),
      status: "approved",
      eligibility: seed.eligibility,
    });
    await notifyMatchingStudents(opp).catch(() => undefined);
    results.push(`posted: ${seed.title}`);
  }
  return NextResponse.json({ ok: true, results });
}
