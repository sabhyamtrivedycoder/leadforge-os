import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { maskSecret } from "@/lib/security/crypto";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

const PUBLIC_KEYS = [
  "sender_name",
  "sender_org",
  "physical_address",
  "webhook_url",
] as const;

const ADMIN_ONLY_KEYS = [
  "global_kill_switch",
  "monthly_action_cap",
  "monthly_credit_cap",
] as const;

const SECRET_KEYS = [
  "hunter_api_key",
  "apollo_api_key",
  "github_api_key",
  "llm_api_key",
  "webhook_secret",
] as const;

export async function GET() {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const settings: Record<string, string> = {};
  for (const k of PUBLIC_KEYS) settings[k] = getSetting(k, "");
  for (const k of ADMIN_ONLY_KEYS) settings[k] = getSetting(k, "");
  for (const k of SECRET_KEYS) {
    // Only expose masked key metadata; never raw secrets
    settings[k] = user.role === "admin" ? maskSecret(getSetting(k, "")) : getSetting(k, "") ? "configured (admin only)" : "";
  }
  return NextResponse.json({ settings, isAdmin: user.role === "admin" });
}

export async function PATCH(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const limited = enforceRouteRateLimit(req, "settings_patch", 20, 60_000, user.id);
  if (limited) return limited;

  const body = (await req.json()) as Record<string, string | boolean>;

  const touchesRestricted =
    ADMIN_ONLY_KEYS.some((k) => body[k] !== undefined) ||
    SECRET_KEYS.some((k) => typeof body[k] === "string" && String(body[k]).trim() && !String(body[k]).includes("...") && !String(body[k]).includes("admin only"));

  if (touchesRestricted && user.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: only admin accounts can modify global API keys or kill switch." },
      { status: 403 }
    );
  }

  for (const k of PUBLIC_KEYS) {
    if (body[k] !== undefined) setSetting(k, String(body[k]).slice(0, 300));
  }
  if (user.role === "admin") {
    for (const k of ADMIN_ONLY_KEYS) {
      if (body[k] !== undefined) setSetting(k, String(body[k]));
    }
    for (const k of SECRET_KEYS) {
      const val = body[k];
      if (typeof val === "string" && val.trim() && !val.includes("...") && !val.includes("admin only")) {
        setSetting(k, val.trim());
      }
    }
  }
  return NextResponse.json({ saved: true });
}
