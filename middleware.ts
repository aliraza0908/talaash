import { NextResponse, type NextRequest } from "next/server";

// Edge-safe Auth.js gate.
//
// Importing `auth` from "@/auth" here would pull Mongoose (via the
// credentials provider) into the Edge runtime, which cannot run it.
// So middleware only checks for the presence of the Auth.js session
// cookie and redirects signed-out visitors to /auth. This is a UX
// gate, not the security boundary: every protected page and API route
// must still verify the real session (and role, for /admin) on the
// server with `auth()` from "@/auth".
//
// Auth.js v5 cookie names: "authjs.session-token" on http and
// "__Secure-authjs.session-token" on https. Large JWTs are chunked
// into ".0", ".1", ... suffixes, so match by prefix.
const SESSION_COOKIE_PREFIXES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
];

export function middleware(request: NextRequest) {
  const hasSessionCookie = request.cookies
    .getAll()
    .some((cookie) =>
      SESSION_COOKIE_PREFIXES.some(
        (prefix) =>
          cookie.name === prefix || cookie.name.startsWith(`${prefix}.`)
      )
    );

  if (!hasSessionCookie) {
    const login = new URL("/auth", request.url);
    login.searchParams.set("callbackUrl", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

// Only signed-in areas are gated. The landing page, /explore, /auth and
// /api/auth stay public and never match this middleware.
export const config = {
  matcher: [
    "/admin/:path*",
    "/feed/:path*",
    "/messages/:path*",
    "/network/:path*",
    "/saved/:path*",
    "/profile/:path*",
    "/settings/:path*",
    "/companies/:path*",
    "/talent/:path*",
    "/u/:path*",
    "/in/:path*",
  ],
};
