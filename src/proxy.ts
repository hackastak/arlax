import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap optimistic check only: redirects to /sign-in when there is no session
 * cookie. It does NOT validate the session. Real checks happen server-side in
 * requireUser()/requireRole() (src/lib/session.ts), called from layouts AND
 * pages. (Next 16 renamed middleware.ts to proxy.ts.)
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/account/:path*", "/admin/:path*"],
};
