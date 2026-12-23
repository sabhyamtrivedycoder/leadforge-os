import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { execute, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { enqueueJob } from "@/lib/engine/orchestrator";
import type { JobRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const jobs = queryAll(
    `SELECT j.*, l.company_name, c.name AS campaign_name
     FROM jobs j
     LEFT JOIN leads l ON l.id = j.lead_id
     LEFT JOIN campaigns c ON c.id = j.campaign_id
     WHERE l.user_id = ? OR c.user_id = ?
     ORDER BY j.created_at DESC
     LIMIT 80`,
    [user.id, user.id]
  );
  return NextResponse.json({ jobs });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const body = (await req.json()) as {
    action?: "enqueue" | "retry_dead_letter";
    jobId?: string;
    leadId?: string;
    campaignId?: string;
    jobType?: JobRecord["job_type"];
  };

  if (body.action === "retry_dead_letter" && body.jobId) {
    // IDOR protection: verify ownership before retrying
    const ownedJob = queryOne(
      `SELECT j.id FROM jobs j
       LEFT JOIN leads l ON l.id = j.lead_id
       LEFT JOIN campaigns c ON c.id = j.campaign_id
       WHERE j.id = ? AND (l.user_id = ? OR c.user_id = ?)`,
      [body.jobId, user.id, user.id]
    );
    if (!ownedJob && user.role !== "admin") {
      return NextResponse.json({ error: "Job not found or forbidden." }, { status: 404 });
    }
    execute(
      "UPDATE jobs SET state = 'queued', attempts = 0, error_message = NULL, next_run_at = ?, updated_at = ? WHERE id = ?",
      [new Date().toISOString(), new Date().toISOString(), body.jobId]
    );
    return NextResponse.json({ retried: true, jobId: body.jobId });
  }

  if (!body.leadId || !body.jobType) {
    return NextResponse.json({ error: "leadId and jobType required" }, { status: 400 });
  }

  // IDOR protection: verify lead belongs to current user
  const ownedLead = queryOne("SELECT id FROM leads WHERE id = ? AND user_id = ?", [body.leadId, user.id]);
  if (!ownedLead && user.role !== "admin") {
    return NextResponse.json({ error: "Lead not found or forbidden." }, { status: 404 });
  }

  const job = enqueueJob({
    leadId: body.leadId,
    campaignId: body.campaignId || null,
    jobType: body.jobType,
    idempotencySeed: String(Date.now()),
  });
  return NextResponse.json({ job }, { status: 201 });
}
