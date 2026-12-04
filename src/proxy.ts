import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isSafeLocalImagePath } from "@/lib/image-url";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // CSRF protection: validate Origin header on mutating API requests
  if (pathname.startsWith("/api")) {
    const method = request.method;
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      const origin = request.headers.get("origin");
      const host = request.headers.get("host");
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            return NextResponse.json(
              { error: "Forbidden: origin mismatch" },
              { status: 403 },
            );
          }
        } catch {
          return NextResponse.json(
            { error: "Forbidden: invalid origin" },
            { status: 403 },
          );
        }
      }
      // Allow requests without Origin header (e.g. same-origin fetch,
      // curl, server-to-server) — SameSite cookie + CORS preflight
      // provide additional layers.
    }
    return NextResponse.next();
  }

  // Page route auth: redirect unauthenticated users to /auth
  if (!(await cookies()).get("auth_session") && !isPublicRoute(pathname)) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set(
      "returnTo",
      `${pathname}${request.nextUrl.search}`,
    );
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

const NOT_PROTECTED_ROUTES = new Set([
  "/",
  "/auth",
  "/auth/login",
  "/auth/register",
  "/auth/reset-password",
  "/favicon.png",
  "/privacy-policy",
  "/terms-of-service",
  "/manifest.json",
  "/manifest.webmanifest",
  "/icon.png",
  "/no-avatar.png",
  "/yandex_82f007f1c17a7d7a.html",
  "/sitemap.xml",
  "/robots.txt",
  "/rjrj.png",
]);

const PUBLIC_PROFILE_RE = /^\/profile\/(?!settings(?:\/|$))[^/]+(?:\/og)?$/;
const PUBLIC_SHARED_BOOK_RE = /^\/sharedbook\/[^/]+$/;

export function isPublicRoute(pathname: string): boolean {
  return (
    NOT_PROTECTED_ROUTES.has(pathname) ||
    isSafeLocalImagePath(pathname) ||
    PUBLIC_PROFILE_RE.test(pathname) ||
    PUBLIC_SHARED_BOOK_RE.test(pathname)
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|og.png|images).*)"],
};
