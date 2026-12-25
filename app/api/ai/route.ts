import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { generateAiContent } from "@/lib/ai";
import { LIMITS } from "@/lib/limits";

const requests = new Map<string, number[]>();
const HOUR = 60 * 60 * 1000;

// Authenticate every AI request (Auth.js session) and apply a small
// per-user in-memory limit. Without an AI provider key the feature is
// honestly unavailable (503), never faked.
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: "Please log in to use AI features." },
        { status: 401 }
      );
    }
    if (!process.env.AI_API_KEY) {
      return NextResponse.json(
        { error: "AI features are not configured yet." },
        { status: 503 }
      );
    }
    const now = Date.now();
    const recent = (requests.get(userId) || []).filter(
      (time) => now - time < HOUR
    );
    if (recent.length >= 10) {
      return NextResponse.json(
        { error: "You have reached the hourly AI limit. Please try again later." },
        { status: 429 }
      );
    }
    requests.set(userId, [...recent, now]);
    const body = await request.json();
    if (JSON.stringify(body).length > LIMITS.aiPayload) {
      return NextResponse.json({ error: "That request is too long." }, { status: 400 });
    }
    if (!["analyzer", "bio", "gig"].includes(body.feature)) {
      return NextResponse.json({ error: "Unknown AI feature." }, { status: 400 });
    }
    const result = await generateAiContent(body);
    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI request failed." },
      { status: 503 }
    );
  }
}
