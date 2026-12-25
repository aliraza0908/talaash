import { NextResponse } from "next/server";

// Simple per-key sliding window limiter (in-memory per server instance).
// Good enough to stop spam bursts; hard quotas belong in the DB layer.
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number): NextResponse | null {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a little and try again." },
      { status: 429 },
    );
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
  return null;
}

export function clientIp(request: Request): string {
  return (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
}
