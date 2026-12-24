import { NextRequest, NextResponse } from "next/server";

const PROTECTED_PAGES = [
  "/dashboard",
  "/leads",
  "/discover",
  "/queue",
  "/orchestrator",
  "/pipeline",
  "/compliance",
  "/onboarding",
  "/admin",
];

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function getAllowedOrigins(req: NextRequest): Set<string> {
  const allowed = new Set<string>();
  allowed.add(normalizeOrigin(req.nextUrl.origin));

  // Behind reverse proxies (Render, Railway, Cloudflare), req.nextUrl.origin is the
  // internal listen address (e.g., http://localhost:3000) rather than the public origin.
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.headers.get("host")?.split(",")[0]?.trim();
  if (host) {
    const isLocal =
      host.startsWith("localhost") ||
      host.startsWith("127.0.0.1") ||
      host.startsWith("0.0.0.0");
    const proto =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (isLocal ? "http" : "https");
    allowed.add(normalizeOrigin(`${proto}://${host}`));
  }

  const envOrigins = (process.env.ALLOWED_ORIGIN || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);
  for (const o of envOrigins) allowed.add(o);
  return allowed;
}

export function isOriginAllowed(origin: string | null, allowedOrigins: Set<string>): boolean {
  if (!origin) return true; // Same-origin non-browser / curl requests without Origin header
  return allowedOrigins.has(normalizeOrigin(origin));
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Enforce HTTPS redirect in production behind reverse proxy
  if (process.env.NODE_ENV === "production") {
    const proto = req.headers.get("x-forwarded-proto");
    const host = req.headers.get("host") || "";
    const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
    if (proto === "http" && !isLocal) {
      const httpsUrl = req.nextUrl.clone();
      httpsUrl.protocol = "https:";
      return NextResponse.redirect(httpsUrl, 308);
    }
  }

  // API CSRF & strict CORS guard
  if (pathname.startsWith("/api/")) {
    const allowedOrigins = getAllowedOrigins(req);
    const origin = req.headers.get("origin");

    if (req.method === "OPTIONS") {
      if (origin && !isOriginAllowed(origin, allowedOrigins)) {
        return new NextResponse(null, { status: 403 });
      }
      const preflight = new NextResponse(null, { status: 204 });
      if (origin && allowedOrigins.has(origin)) {
        preflight.headers.set("Access-Control-Allow-Origin", origin);
        preflight.headers.set("Access-Control-Allow-Credentials", "true");
        preflight.headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
        preflight.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
        preflight.headers.set("Vary", "Origin");
      }
      return preflight;
    }

    if (MUTATING_METHODS.has(req.method)) {
      if (origin && !isOriginAllowed(origin, allowedOrigins)) {
        return NextResponse.json(
          { error: "CSRF protection: cross-origin request blocked." },
          { status: 403 }
        );
      }
      const fetchSite = req.headers.get("sec-fetch-site");
      if (fetchSite === "cross-site") {
        return NextResponse.json(
          { error: "CSRF protection: cross-site request blocked." },
          { status: 403 }
        );
      }
    }

    const res = NextResponse.next();
    if (origin && allowedOrigins.has(origin)) {
      res.headers.set("Access-Control-Allow-Origin", origin);
      res.headers.set("Access-Control-Allow-Credentials", "true");
      res.headers.set("Vary", "Origin");
    }
    return res;
  }

  // Edge auth redirect for protected UI pages when session cookie is missing
  const needsAuth = PROTECTED_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (needsAuth) {
    const sessionCookie = req.cookies.get("lf_session")?.value;
    if (!sessionCookie) {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
