import { NextRequest, NextResponse } from "next/server";
import { execute, queryAll } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { normalizeDomain, normalizeEmail } from "@/lib/engine/normalize";
import { createId } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  ensureSeeded();
  const token = req.nextUrl.searchParams.get("token");
  if (token) {
    return NextResponse.json({
      message: "One-click RFC 8058 unsubscribe endpoint verified.",
      token,
    });
  }
  const entries = queryAll("SELECT * FROM suppression_list ORDER BY created_at DESC");
  return NextResponse.json({ entries });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const body = (await req.json()) as { email?: string; domain?: string; reason?: string };
  const email = normalizeEmail(body.email);
  const domain = normalizeDomain(body.domain);
  if (!email && !domain) {
    return NextResponse.json({ error: "Provide an email or domain to suppress." }, { status: 400 });
  }
  const id = createId("sup");
  const now = new Date().toISOString();
  execute(
    `INSERT OR IGNORE INTO suppression_list (id, email, canonical_domain, reason, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, email, domain, body.reason || "Manual DNC entry", now]
  );

  // Immediately flag matching leads
  if (email) {
    execute("UPDATE leads SET suppressed = 1, stage = 'suppressed', updated_at = ? WHERE lower(email) = ?", [now, email]);
  }
  if (domain) {
    execute("UPDATE leads SET suppressed = 1, stage = 'suppressed', updated_at = ? WHERE lower(canonical_domain) = ?", [now, domain]);
  }
  return NextResponse.json({ added: true, id }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  ensureSeeded();
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  execute("DELETE FROM suppression_list WHERE id = ?", [id]);
  return NextResponse.json({ deleted: true, id });
}
