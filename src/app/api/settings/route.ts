import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { maskSecret } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

const PUBLIC_KEYS = [
  "sender_name",
  "sender_org",
  "physical_address",
  "webhook_url",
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
  const { error } = await requireApiUser();
  if (error) return error;

  const settings: Record<string, string> = {};
  for (const k of PUBLIC_KEYS) settings[k] = getSetting(k, "");
  for (const k of SECRET_KEYS) settings[k] = maskSecret(getSetting(k, ""));
  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  ensureSeeded();
  const { error } = await requireApiUser();
  if (error) return error;

  const body = (await req.json()) as Record<string, string | boolean>;
  for (const k of PUBLIC_KEYS) {
    if (body[k] !== undefined) setSetting(k, String(body[k]));
  }
  for (const k of SECRET_KEYS) {
    const val = body[k];
    if (typeof val === "string" && val.trim() && !val.includes("...")) {
      setSetting(k, val.trim());
    }
  }
  return NextResponse.json({ saved: true });
}
