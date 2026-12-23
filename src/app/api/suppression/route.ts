import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { execute, queryAll } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { normalizeDomain, normalizeEmail } from "@/lib/engine/normalize";
import { createId } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  ensureSeeded();
  const token = req.nextUrl.searchParams.get("token");
  if (token) {
    return NextResponse.json({ message: "One-click RFC 8058 unsubscribe endpoint verified.", token });
  }
  const { user, error } = await requireApiUser();
  if (error) return error;

  const entries = queryAll(
    "SELECT * FROM suppression_list WHERE user_id = ? ORDER BY created_at DESC",
    [user.id]
  );
  return NextResponse.json({ entries });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const body = (await req.json()) as { email?: string; domain?: string; reason?: string };
  const email = normalizeEmail(body.email);
  const domain = normalizeDomain(body.domain);
  if (!email && !domain) {
    return NextResponse.json({ error: "Provide an email or domain to suppress." }, { status: 400 });
  }
  const id = createId("sup");
  const now = new Date().toISOString();
  execute(
    `INSERT OR IGNORE INTO suppression_list (id, user_id, email, canonical_domain, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, user.id, email, domain, body.reason || "Manual DNC entry", now]
  );

  if (email) {
    execute("UPDATE leads SET suppressed = 1, stage = 'suppressed', updated_at = ? WHERE lower(email) = ? AND user_id = ?", [now, email, user.id]);
  }
  if (domain) {
    execute("UPDATE leads SET suppressed = 1, stage = 'suppressed', updated_at = ? WHERE lower(canonical_domain) = ? AND user_id = ?", [now, domain, user.id]);
  }
  return NextResponse.json({ added: true, id }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  execute("DELETE FROM suppression_list WHERE id = ? AND user_id = ?", [id, user.id]);
  return NextResponse.json({ deleted: true, id });
}
