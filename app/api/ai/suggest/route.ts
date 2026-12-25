import { NextResponse } from "next/server";
import { auth } from "@/auth";

// "Suggest a description" for onboarding/profile.
// - With GEMINI_API_KEY set: real Gemini generation.
// - Without it: an honest template built from the user's own keywords,
//   labelled source:"template" so the UI never claims it is AI.
// Rate limited per user/IP; output capped at 500 characters.

const requests = new Map<string, number[]>();
const HOUR = 60 * 60 * 1000;

function clean(value: unknown, max: number): string {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function templateSuggestion(input: {
  kind: string;
  name: string;
  businessType: string;
  industry: string;
  city: string;
  keywords: string[];
}): string {
  const words = input.keywords.filter(Boolean).slice(0, 6);
  if (input.kind === "client") {
    const who = input.name || "We";
    const type = input.businessType ? input.businessType.toLowerCase() : "business";
    const industry = input.industry ? ` in ${input.industry.toLowerCase()}` : "";
    const city = input.city ? ` based in ${input.city}` : "";
    const focus = words.length
      ? ` We are looking for talented students for ${words.join(", ")}.`
      : " We hire talented students for real projects.";
    return `${who} is a ${type}${industry}${city}.${focus} Clear briefs, fair payment through Talaash escrow, and work that helps you grow your portfolio.`.slice(0, 500);
  }
  const skills = words.length ? words.join(", ") : "building useful projects";
  const city = input.city ? ` from ${input.city}` : "";
  return `I am a student${city} focused on ${skills}. I enjoy turning ideas into clean, working results and I am looking for projects where I can learn fast and deliver on time.`.slice(0, 500);
}

async function geminiSuggestion(prompt: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 220 },
      }),
    },
  );
  if (!response.ok) return null;
  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, 500) : null;
}

export async function POST(request: Request) {
  try {
    const session = await auth().catch(() => null);
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const bucket = session?.user?.id ? `user:${session.user.id}` : `ip:${ip}`;
    const now = Date.now();
    const recent = (requests.get(bucket) || []).filter((t) => now - t < HOUR);
    if (recent.length >= 10) {
      return NextResponse.json(
        { error: "Too many suggestions. Please try again later." },
        { status: 429 },
      );
    }
    requests.set(bucket, [...recent, now]);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const input = {
      kind: body.kind === "client" ? "client" : "student",
      name: clean(body.name, 80),
      businessType: clean(body.business_type, 60),
      industry: clean(body.industry, 60),
      city: clean(body.city, 80),
      keywords: Array.isArray(body.keywords)
        ? body.keywords.map((k) => clean(k, 40)).filter(Boolean).slice(0, 8)
        : clean(body.keywords, 200).split(",").map((k) => k.trim()).filter(Boolean).slice(0, 8),
    };

    const prompt =
      input.kind === "client"
        ? `Write a professional English short description (max 420 characters, 2-3 sentences, no emojis, no invented claims or numbers) for a business joining a student talent platform. Business name: ${input.name || "not given"}. Type: ${input.businessType || "business"}. Industry: ${input.industry || "not given"}. City: ${input.city || "Pakistan"}. They want help with: ${input.keywords.join(", ") || "student projects"}. Mention fair payment through escrow only if natural. Return only the description text.`
        : `Write a professional English short intro (max 420 characters, 2-3 sentences, first person, no emojis, no invented claims) for a student profile. Name: ${input.name || "not given"}. City: ${input.city || "Pakistan"}. Skills/interests: ${input.keywords.join(", ") || "building projects"}. Return only the intro text.`;

    const ai = await geminiSuggestion(prompt).catch(() => null);
    if (ai) return NextResponse.json({ suggestion: ai, source: "gemini" });
    return NextResponse.json({
      suggestion: templateSuggestion(input),
      source: "template",
      note: "AI suggestions are not set up yet, so this is a smart template you can edit.",
    });
  } catch {
    return NextResponse.json(
      { error: "Suggestion could not be generated. Please write it yourself." },
      { status: 503 },
    );
  }
}
