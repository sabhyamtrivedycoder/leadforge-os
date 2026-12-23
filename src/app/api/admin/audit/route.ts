import { NextResponse } from "next/server";
import { requireAdminApiUser } from "@/lib/auth";
import { isGlobalKillSwitchActive, queryOne } from "@/lib/db/client";
import { isFirebaseConfigured } from "@/lib/firebase";
import { getSupabaseStatus } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminApiUser();
  if (error) return error;

  const userCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM users")?.c ?? 0);
  const leadCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM leads")?.c ?? 0);
  const sessionCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM sessions")?.c ?? 0);
  const suppressedCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM suppression_list")?.c ?? 0);

  return NextResponse.json({
    stats: {
      users: userCount,
      leads: leadCount,
      activeSessions: sessionCount,
      suppressedEntries: suppressedCount,
    },
    controls: {
      authProvider: isFirebaseConfigured() ? "firebase_hybrid" : getSupabaseStatus().activeAuthProvider,
      firebaseConfigured: isFirebaseConfigured(),
      supabaseConfigured: getSupabaseStatus().configured,
      passwordHashing: "scrypt + 16-byte random salt + timingSafeEqual",
      sessionCookies: "HttpOnly, SameSite=Lax, hashed SHA-256 token in SQLite",
      csrfProtection: "Origin allowlist + Sec-Fetch-Site cross-site rejection",
      corsPolicy: process.env.ALLOWED_ORIGIN || "same-origin only (no wildcard)",
      securityHeaders: "CSP, HSTS, X-Frame-Options: DENY, nosniff, Referrer-Policy, Permissions-Policy",
      ssrfGuard: "Active (blocks loopback, RFC1918, metadata, IPv6 local)",
      sqlProtection: "100% parameterized queries + strict ORDER BY allowlist",
      xssProtection: "Zero dangerouslySetInnerHTML/innerHTML + server-side text sanitization",
      uploadCapBytes: 1_000_000,
      globalDiscoverCapPerHour: Number(process.env.GLOBAL_MAX_DISCOVER_PER_HOUR || "60"),
      globalAuditCapPerHour: Number(process.env.GLOBAL_MAX_AUDIT_PER_HOUR || "40"),
      killSwitchActive: isGlobalKillSwitchActive(),
      debugSourceMaps: false,
      poweredByHeader: false,
    },
  });
}
