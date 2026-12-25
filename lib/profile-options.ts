// Standard profile options. Institute, degree and semester are chosen
// from these lists instead of free text, so random values cannot pass.
// "Other: <text>" is the only escape hatch and is length/format checked
// on the server. A university domain here means: a student email ending
// in that domain proves the institute (email-domain verification).

export type University = { name: string; domain?: string; domains?: string[] };

export const UNIVERSITIES: University[] = [
  { name: "COMSATS University Islamabad — Sahiwal Campus", domain: "comsats.edu.pk", domains: ["cuisahiwal.edu.pk"] },
  { name: "COMSATS University Islamabad — Islamabad Campus", domain: "comsats.edu.pk" },
  { name: "COMSATS University Islamabad — Lahore Campus", domain: "comsats.edu.pk" },
  { name: "COMSATS University Islamabad — Abbottabad Campus", domain: "comsats.edu.pk" },
  { name: "COMSATS University Islamabad — Wah Campus", domain: "comsats.edu.pk" },
  { name: "COMSATS University Islamabad — Attock Campus", domain: "comsats.edu.pk" },
  { name: "COMSATS University Islamabad — Vehari Campus", domain: "comsats.edu.pk" },
  { name: "University of the Punjab, Lahore", domain: "pu.edu.pk" },
  { name: "University of Engineering and Technology, Lahore", domain: "uet.edu.pk" },
  { name: "Lahore University of Management Sciences (LUMS)", domain: "lums.edu.pk" },
  { name: "National University of Sciences and Technology (NUST)", domain: "nust.edu.pk" },
  { name: "Quaid-i-Azam University, Islamabad", domain: "qau.edu.pk" },
  { name: "FAST National University", domain: "nu.edu.pk" },
  { name: "Ghulam Ishaq Khan Institute (GIKI)", domain: "giki.edu.pk" },
  { name: "University of Central Punjab (UCP)", domain: "ucp.edu.pk" },
  { name: "University of Management and Technology (UMT)", domain: "umt.edu.pk" },
  { name: "Superior University, Lahore", domain: "superior.edu.pk" },
  { name: "Government College University, Lahore", domain: "gcu.edu.pk" },
  { name: "Bahauddin Zakariya University, Multan", domain: "bzu.edu.pk" },
  { name: "University of Agriculture, Faisalabad", domain: "uaf.edu.pk" },
  { name: "The Islamia University of Bahawalpur", domain: "iub.edu.pk" },
  { name: "University of Sahiwal" },
  { name: "Air University, Islamabad", domain: "au.edu.pk" },
  { name: "Bahria University", domain: "bahria.edu.pk" },
  { name: "Institute of Space Technology, Islamabad", domain: "ist.edu.pk" },
  { name: "PIEAS, Islamabad", domain: "pieas.edu.pk" },
  { name: "Information Technology University, Lahore", domain: "itu.edu.pk" },
  { name: "UET Taxila", domain: "uettaxila.edu.pk" },
  { name: "University of Karachi", domain: "uok.edu.pk" },
  { name: "NED University, Karachi", domain: "neduet.edu.pk" },
  { name: "IBA Karachi", domain: "iba.edu.pk" },
  { name: "SZABIST" },
  { name: "University of Peshawar", domain: "uop.edu.pk" },
  { name: "UET Peshawar", domain: "uetpeshawar.edu.pk" },
  { name: "BUITEMS, Quetta", domain: "buitms.edu.pk" },
  { name: "University of Balochistan, Quetta", domain: "uob.edu.pk" },
  { name: "University of Sindh, Jamshoro", domain: "usindh.edu.pk" },
  { name: "Mehran University, Jamshoro", domain: "muet.edu.pk" },
  { name: "QUEST, Nawabshah", domain: "quest.edu.pk" },
  { name: "University of Gujrat", domain: "uog.edu.pk" },
  { name: "University of Sargodha", domain: "uos.edu.pk" },
  { name: "Government College University, Faisalabad", domain: "gcuf.edu.pk" },
  { name: "Virtual University of Pakistan", domain: "vu.edu.pk" },
  { name: "Allama Iqbal Open University", domain: "aiou.edu.pk" },
  { name: "Riphah International University", domain: "riphah.edu.pk" },
  { name: "University of Lahore" },
  { name: "University of South Asia, Lahore" },
  { name: "Forman Christian College, Lahore" },
  { name: "Kinnaird College, Lahore" },
  { name: "Lahore College for Women University" },
  { name: "University of Education, Lahore" },
  { name: "Minhaj University, Lahore" },
  { name: "University of Okara" },
  { name: "University of Jhang" },
  { name: "Ghazi University, Dera Ghazi Khan" },
  { name: "Khwaja Fareed University, Rahim Yar Khan" },
  { name: "Emerson University, Multan" },
  { name: "Women University, Multan" },
  { name: "Fatima Jinnah Women University, Rawalpindi" },
  { name: "PMAS Arid Agriculture University, Rawalpindi" },
  { name: "University of Wah" },
  { name: "HITEC University, Taxila" },
  { name: "Capital University of Science and Technology, Islamabad" },
  { name: "Islamabad Medical and Dental College" },
  { name: "Shifa Tameer-e-Millat University, Islamabad" },
  { name: "Foundation University, Islamabad" },
  { name: "National Defence University, Islamabad" },
  { name: "Pakistan Institute of Development Economics, Islamabad" },
  { name: "University of Haripur" },
  { name: "Hazara University, Mansehra" },
  { name: "University of Malakand" },
  { name: "Abdul Wali Khan University, Mardan" },
  { name: "Kohat University of Science and Technology" },
  { name: "Gomal University, Dera Ismail Khan" },
  { name: "University of Science and Technology, Bannu" },
  { name: "Sardar Bahadur Khan Women's University, Quetta" },
  { name: "Lasbela University of Agriculture, Water and Marine Sciences" },
  { name: "University of Turbat" },
  { name: "Shah Abdul Latif University, Khairpur" },
  { name: "Sukkur IBA University" },
  { name: "Benazir Bhutto Shaheed University, Lyari" },
  { name: "Dawood University, Karachi" },
  { name: "Sir Syed University, Karachi" },
  { name: "Iqra University, Karachi" },
  { name: "Habib University, Karachi" },
  { name: "Aga Khan University, Karachi" },
  { name: "Dow University of Health Sciences, Karachi" },
  { name: "University of Azad Jammu and Kashmir" },
  { name: "Mirpur University of Science and Technology" },
  { name: "Karakoram International University, Gilgit" },
  { name: "University of Baltistan, Skardu" },
];

export const DEGREES = [
  "BS Computer Science",
  "BS Software Engineering",
  "BS Artificial Intelligence",
  "BS Data Science",
  "BS Information Technology",
  "BS Cyber Security",
  "BS Computer Engineering",
  "BS Electrical Engineering",
  "BS Electronics Engineering",
  "BS Mechanical Engineering",
  "BS Civil Engineering",
  "BS Chemical Engineering",
  "BBA",
  "BS Accounting and Finance",
  "BS Economics",
  "BS Psychology",
  "BS English",
  "BS Urdu",
  "BS Mathematics",
  "BS Physics",
  "BS Chemistry",
  "BS Biology",
  "BS Biotechnology",
  "BS Environmental Science",
  "BS Media and Communication",
  "BS International Relations",
  "BS Political Science",
  "BS Sociology",
  "BS Education (B.Ed)",
  "MBBS",
  "BDS",
  "Pharm-D",
  "LLB",
  "BS Nursing",
  "BS Agriculture",
  "BS Food Science",
  "B.Arch (Architecture)",
  "BFA (Fine Arts)",
  "MS / MPhil",
  "PhD",
  "Intermediate (FSc / ICS / FA)",
  "Matric",
] as const;

export const BUSINESS_TYPES = ["Startup", "Agency", "Company", "Shop", "Individual", "Other"] as const;
export const INDUSTRIES = [
  "Software & IT", "E-commerce", "Education", "Healthcare", "Real estate",
  "Food & restaurants", "Fashion & retail", "Marketing & media",
  "Finance", "Travel & hospitality", "Manufacturing", "Other",
] as const;
export function businessTypeError(value: string): string | null {
  if (!value) return null;
  return (BUSINESS_TYPES as readonly string[]).includes(value)
    ? null
    : "Select a business type from the list.";
}
export function industryError(value: string): string | null {
  if (!value) return null;
  return (INDUSTRIES as readonly string[]).includes(value)
    ? null
    : "Select an industry from the list.";
}

export const SEMESTERS = [
  "1st", "2nd", "3rd", "4th", "5th", "6th",
  "7th", "8th", "9th", "10th", "11th", "12th",
] as const;

export const OTHER_PREFIX = "Other: ";

function otherError(label: string, value: string, max: number): string | null {
  const text = value.slice(OTHER_PREFIX.length).trim();
  if (text.length < 2 || text.length > max) {
    return `${label} must be 2-${max} characters.`;
  }
  if (!/\p{L}/u.test(text) || /^[\d\s]+$/.test(text)) {
    return `${label} must contain letters, not only numbers or symbols.`;
  }
  return null;
}

/** Institute must be a listed university or "Other: <name>" (max 80). */
export function instituteError(value: string): string | null {
  if (!value) return null;
  if (UNIVERSITIES.some((u) => u.name === value)) return null;
  if (value.startsWith(OTHER_PREFIX)) return otherError("Institute name", value, 80);
  return "Choose your institute from the list, or pick Other and write its name.";
}

/** Degree must be a listed program or "Other: <program>" (max 60). */
export function degreeError(value: string): string | null {
  if (!value) return null;
  if ((DEGREES as readonly string[]).includes(value)) return null;
  if (value.startsWith(OTHER_PREFIX)) return otherError("Degree name", value, 60);
  return "Choose your degree from the list, or pick Other and write it.";
}

export function semesterError(value: string): string | null {
  if (!value) return null;
  if ((SEMESTERS as readonly string[]).includes(value)) return null;
  return "Choose your current semester from the list (1st to 12th).";
}

/** University whose email domain matches this address, if known. */
export function universityForEmail(email: string): University | null {
  const domain = (email.split("@")[1] || "").toLowerCase();
  if (!domain) return null;
  return (
    UNIVERSITIES.find((u) =>
      [u.domain, ...(u.domains || [])].some(
        (d) => d && (domain === d || domain.endsWith(`.${d}`)),
      ),
    ) || null
  );
}

/** True when the chosen institute's domain matches the email domain. */
export function instituteMatchesEmail(institute: string, email: string): boolean {
  const match = universityForEmail(email);
  if (!match) return false;
  const chosen = UNIVERSITIES.find((u) => u.name === institute);
  return Boolean(chosen && (chosen.domain === match.domain || (chosen.domains || []).some((d) => match.domain === d || (match.domains || []).includes(d)) || chosen.name === match.name));
}

/**
 * When the email domain belongs to a known university, the chosen
 * institute must be that university (any of its campuses). This is the
 * honest verification: the email domain proves the institute.
 */
export function instituteMismatchError(institute: string, email: string): string | null {
  const match = universityForEmail(email);
  if (!match || !institute) return null;
  if (instituteMatchesEmail(institute, email)) return null;
  return `Your email domain belongs to ${match.name.split(" — ")[0]}. Choose that institute, or use a different email.`;
}
