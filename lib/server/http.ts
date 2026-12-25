import { NextResponse } from "next/server";
import { auth } from "@/auth";

/** Signed-in user from the Auth.js session, or null. */
export async function getAuthUser(): Promise<{ id: string; role: string | null } | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  return {
    id: String(session.user.id),
    role: (session.user as { role?: string }).role || null,
  };
}

/** Parse a JSON body; malformed JSON becomes {} so validation returns 400. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJson(request: Request): Promise<Record<string, any>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

/** Honest 500: log the real error server-side, never leak internals. */
export function serverError(error: unknown, label: string) {
  console.error(`[api] ${label} failed`, error);
  return NextResponse.json(
    { error: "Something went wrong. Please try again." },
    { status: 500 },
  );
}

export function unauthorized(message = "Sign in required.") {
  return NextResponse.json({ error: message }, { status: 401 });
}
