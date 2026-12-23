import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { execute, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { getSentCountToday } from "@/lib/engine/orchestrator";
import { createId } from "@/lib/security/crypto";
import type { CampaignRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const CreateCampaignSchema = z.object({
  name: z.string().min(2).max(100),
  category: z.string(),
  mode: z.enum(["manual", "semi_auto", "auto"]),
  product_brief: z.string().max(1000).default(""),
  target_brief: z.string().max(1000).default(""),
  confidence_threshold: z.number().min(0.1).max(0.99).default(0.72),
  credit_budget_cap: z.number().min(1).max(50000).default(250),
  daily_send_cap: z.number().min(1).max(500).default(35),
  send_window_start: z.number().min(0).max(23).default(9),
  send_window_end: z.number().min(1).max(24).default(18),
  schedule_minutes: z.number().min(5).max(1440).default(60),
});

export async function GET() {
  ensureSeeded();
  const rows = queryAll<CampaignRecord>("SELECT * FROM campaigns ORDER BY created_at DESC");
  const campaigns = rows.map((c) => {
    const leadCount = Number(
      queryOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM leads WHERE campaign_id = ?", [c.id])?.cnt ?? 0
    );
    return {
      ...c,
      lead_count: leadCount,
      sent_today: getSentCountToday(c.id),
    };
  });
  return NextResponse.json({ campaigns });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const parsed = CreateCampaignSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid campaign payload", details: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;
  const id = createId("cmp");
  const now = new Date().toISOString();
  execute(
    `INSERT INTO campaigns (
       id, name, category, mode, product_brief, target_brief, icp_refinements_json,
       confidence_threshold, credit_budget_cap, daily_send_cap, send_window_start,
       send_window_end, timezone, schedule_minutes, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, 'active', ?, ?)`,
    [
      id,
      d.name,
      d.category,
      d.mode,
      d.product_brief,
      d.target_brief,
      d.confidence_threshold,
      d.credit_budget_cap,
      d.daily_send_cap,
      d.send_window_start,
      d.send_window_end,
      d.schedule_minutes,
      now,
      now,
    ]
  );
  const campaign = queryOne<CampaignRecord>("SELECT * FROM campaigns WHERE id = ?", [id]);
  return NextResponse.json({ campaign }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  ensureSeeded();
  const body = (await req.json()) as { id?: string; status?: "active" | "paused" | "stopped"; mode?: "manual" | "semi_auto" | "auto" };
  if (!body.id) return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  const now = new Date().toISOString();
  if (body.status) {
    execute("UPDATE campaigns SET status = ?, updated_at = ? WHERE id = ?", [body.status, now, body.id]);
  }
  if (body.mode) {
    execute("UPDATE campaigns SET mode = ?, updated_at = ? WHERE id = ?", [body.mode, now, body.id]);
  }
  return NextResponse.json({ campaign: queryOne("SELECT * FROM campaigns WHERE id = ?", [body.id]) });
}
