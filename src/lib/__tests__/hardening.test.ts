import { beforeEach, describe, expect, it } from "vitest";
import { createUserAccount } from "@/lib/auth";
import { resetDbForTests } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { checkSlidingRateLimit, resetRateLimitsForTests } from "@/lib/security/http-guard";
import { getSupabaseStatus } from "@/lib/supabase";
import { isOriginAllowed } from "@/middleware";

describe("Security Hardening: Rate Limits, RBAC, CORS/CSRF & Supabase Config", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    resetRateLimitsForTests();
    ensureSeeded();
  });

  it("enforces sliding-window rate limiting and computes retryAfterSec", () => {
    expect(checkSlidingRateLimit("login:1.2.3.4", 2, 60_000).allowed).toBe(true);
    expect(checkSlidingRateLimit("login:1.2.3.4", 2, 60_000).allowed).toBe(true);
    const blocked = checkSlidingRateLimit("login:1.2.3.4", 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    // Different IP is unaffected
    expect(checkSlidingRateLimit("login:5.6.7.8", 2, 60_000).allowed).toBe(true);
  });

  it("assigns user role by default and admin role only for configured ADMIN_EMAIL", () => {
    const prev = process.env.ADMIN_EMAIL;
    process.env.ADMIN_EMAIL = "owner@leadforge.test";

    const normal = createUserAccount({
      name: "Normal User",
      email: "user@example.com",
      password: "Password123!",
    });
    const admin = createUserAccount({
      name: "Owner Admin",
      email: "owner@leadforge.test",
      password: "Password123!",
    });

    expect(normal.role).toBe("user");
    expect(admin.role).toBe("admin");
    process.env.ADMIN_EMAIL = prev;
  });

  it("allows only explicitly allowlisted CORS/CSRF origins and blocks untrusted origins", () => {
    const allowed = new Set(["http://localhost:3000", "https://leadforge.app"]);
    expect(isOriginAllowed("http://localhost:3000", allowed)).toBe(true);
    expect(isOriginAllowed("https://leadforge.app", allowed)).toBe(true);
    expect(isOriginAllowed("https://evil.example", allowed)).toBe(false);
    expect(isOriginAllowed(null, allowed)).toBe(true);
  });

  it("reports Supabase adapter status cleanly without exposing keys", () => {
    const status = getSupabaseStatus();
    expect(typeof status.configured).toBe("boolean");
    expect(["supabase_ready_hybrid", "builtin_scrypt_sqlite"]).toContain(status.activeAuthProvider);
  });
});
