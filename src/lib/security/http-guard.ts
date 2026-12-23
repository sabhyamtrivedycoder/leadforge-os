import { NextRequest, NextResponse } from "next/server";

interface RateEntry {
  timestamps: number[];
}

const store = new Map<string, RateEntry>();

export function getClientIp(req: NextRequest): string {
  // Prevent Spoofed IP Header bypass: only trust forwarded headers when explicitly behind a trusted proxy.
  if (process.env.TRUST_PROXY === "true") {
    const realIp = req.headers.get("x-real-ip");
    if (realIp && realIp.trim()) return realIp.trim().slice(0, 64);
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) {
      const hops = fwd.split(",").map((h) => h.trim()).filter(Boolean);
      if (hops.length > 0) return hops[hops.length - 1].slice(0, 64);
    }
  }
  return "direct-client";
}

export function checkSlidingRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = store.get(key) || { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, entry);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  entry.timestamps.push(now);
  store.set(key, entry);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.timestamps.length),
    retryAfterSec: 0,
  };
}

export function rateLimitResponse(retryAfterSec: number, message?: string): NextResponse {
  return NextResponse.json(
    {
      error: message || `Too many requests. Try again in ${retryAfterSec}s.`,
      code: "RATE_LIMITED",
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    }
  );
}

export function enforceRouteRateLimit(
  req: NextRequest,
  bucket: string,
  maxRequests: number,
  windowMs: number,
  customKey?: string
): NextResponse | null {
  const identity = customKey || getClientIp(req);
  const res = checkSlidingRateLimit(`${bucket}:${identity}`, maxRequests, windowMs);
  if (!res.allowed) {
    return rateLimitResponse(res.retryAfterSec);
  }
  return null;
}

export function resetRateLimitsForTests(): void {
  store.clear();
}
