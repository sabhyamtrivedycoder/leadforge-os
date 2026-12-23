import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { queryAll } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { recordSimulatedWebhook } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const messages = queryAll(
    `SELECT m.*, l.company_name
     FROM outbox_messages m
     JOIN leads l ON l.id = m.lead_id
     WHERE l.user_id = ?
     ORDER BY m.created_at DESC
     LIMIT 100`,
    [user.id]
  );
  const webhooks = queryAll(
    "SELECT * FROM webhook_deliveries WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC LIMIT 50",
    [user.id]
  );
  return NextResponse.json({ messages, webhooks });
}

export async function POST() {
  ensureSeeded();
  const { error } = await requireApiUser();
  if (error) return error;
  recordSimulatedWebhook("leadforge.test_ping", { status: "ok", ts: new Date().toISOString() });
  return NextResponse.json({ dispatched: true });
}
