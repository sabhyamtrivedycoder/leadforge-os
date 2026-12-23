import { NextResponse } from "next/server";
import { queryAll } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { recordSimulatedWebhook } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();
  const messages = queryAll(
    `SELECT m.*, l.company_name
     FROM outbox_messages m
     JOIN leads l ON l.id = m.lead_id
     ORDER BY m.created_at DESC
     LIMIT 100`
  );
  const webhooks = queryAll("SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT 50");
  return NextResponse.json({ messages, webhooks });
}

export async function POST() {
  ensureSeeded();
  recordSimulatedWebhook("leadforge.test_ping", { status: "ok", ts: new Date().toISOString() });
  return NextResponse.json({ dispatched: true });
}
