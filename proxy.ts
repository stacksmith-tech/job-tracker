import { NextResponse, type NextRequest } from "next/server";
import {
  isPlausibleSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/session-token";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/sign-in" ||
    pathname.startsWith("/sign-in/") ||
    pathname === "/sign-up" ||
    pathname.startsWith("/sign-up/") ||
    pathname === "/forgot-password" ||
    pathname.startsWith("/forgot-password/") ||
    pathname === "/reset-password" ||
    pathname.startsWith("/reset-password/") ||
    pathname.startsWith("/api/extension/") ||
    pathname === "/api/cron/weekly-radar"
  );
}

function withSecurityHeaders(response: NextResponse, pathname: string): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set(
    "Referrer-Policy",
    pathname === "/reset-password" || pathname.startsWith("/reset-password/")
      ? "no-referrer"
      : "strict-origin-when-cross-origin"
  );
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
  return response;
}

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) {
    return withSecurityHeaders(NextResponse.next(), pathname);
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (isPlausibleSessionToken(token)) {
    return withSecurityHeaders(NextResponse.next(), pathname);
  }

  if (pathname.startsWith("/api/")) {
    return withSecurityHeaders(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      pathname
    );
  }

  const signInUrl = new URL("/sign-in", req.url);
  if (pathname !== "/") {
    signInUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return withSecurityHeaders(NextResponse.redirect(signInUrl), pathname);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
