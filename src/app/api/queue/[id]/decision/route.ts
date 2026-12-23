import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { execute, getSetting, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { dispatchGuardedMessage } from "@/lib/engine/orchestrator";
import { createUnsubscribeToken } from "@/lib/security/crypto";
import { buildComplianceFooter } from "@/lib/security/sanitize";
import type { ApprovalQueueRecord, CampaignRecord, LeadRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const DecisionSchema = z.object({
  decision: z.enum(["approve", "reject", "save_edit"]),
  draft_subject: z.string().max(240).optional(),
  draft_body: z.string().max(5000).optional(),
  reviewer_note: z.string().max(600).optional(),
  refine_icp: z.boolean().default(false),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { id } = await context.params;
  const item = queryOne<ApprovalQueueRecord>(
    `SELECT q.* FROM approval_queue q
     JOIN leads l ON l.id = q.lead_id
     WHERE q.id = ? AND l.user_id = ?`,
    [id, user.id]
  );
  if (!item) {
    return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
  }

  const parsed = DecisionSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid decision payload", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const lead = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [item.lead_id]);
  const campaign = item.campaign_id
    ? queryOne<CampaignRecord>("SELECT * FROM campaigns WHERE id = ?", [item.campaign_id])
    : undefined;

  const subject = d.draft_subject ?? item.draft_subject ?? "";
  const body = d.draft_body ?? item.draft_body;

  if (d.decision === "save_edit") {
    execute(
      "UPDATE approval_queue SET draft_subject = ?, draft_body = ?, reviewer_note = ?, status = 'pending' WHERE id = ?",
      [subject, body, d.reviewer_note ?? item.reviewer_note, id]
    );
    return NextResponse.json({ status: "edited", id });
  }

  if (d.decision === "reject") {
    execute(
      "UPDATE approval_queue SET status = 'rejected', reviewer_note = ?, resolved_at = ? WHERE id = ?",
      [d.reviewer_note ?? "Rejected in HITL review", now, id]
    );
    if (lead) {
      execute("UPDATE leads SET stage = 'suppressed', suppressed = 1, updated_at = ? WHERE id = ?", [now, lead.id]);
    }
    // OpenOutreach-style ICP refinement feedback loop
    if (d.refine_icp && campaign && d.reviewer_note) {
      let existingRefinements: string[] = [];
      try {
        existingRefinements = JSON.parse(campaign.icp_refinements_json || "[]");
      } catch {
        existingRefinements = [];
      }
      existingRefinements.push(`[${now.slice(0, 10)}] ${d.reviewer_note}`);
      execute("UPDATE campaigns SET icp_refinements_json = ?, updated_at = ? WHERE id = ?", [
        JSON.stringify(existingRefinements.slice(-20)),
        now,
        campaign.id,
      ]);
    }
    return NextResponse.json({ status: "rejected", id });
  }

  // Approve -> dispatch into guarded Safe Outbox
  execute(
    "UPDATE approval_queue SET status = 'approved', draft_subject = ?, draft_body = ?, reviewer_note = ?, resolved_at = ? WHERE id = ?",
    [subject, body, d.reviewer_note ?? "Approved by reviewer", now, id]
  );

  let dispatchResult = null;
  if (lead) {
    execute("UPDATE leads SET stage = 'approved', updated_at = ? WHERE id = ?", [now, lead.id]);
    const unsubToken = createUnsubscribeToken(lead.id, lead.email || lead.id);
    const footer =
      item.draft_channel === "email"
        ? buildComplianceFooter({
            senderName: getSetting("sender_name", "Sabhyam Trivedy"),
            senderOrg: getSetting("sender_org", "LeadForge Studio"),
            physicalAddress: getSetting("physical_address", "Sector 50, Gurugram, Haryana, India"),
            region: lead.compliance_region,
            unsubscribeToken: unsubToken,
          })
        : "";
    dispatchResult = dispatchGuardedMessage({
      lead,
      campaign,
      channel: item.draft_channel,
      subject,
      body,
      complianceFooter: footer,
      unsubscribeToken: unsubToken,
      hourOverride: 11,
    });
  }

  return NextResponse.json({ status: "approved", id, dispatch: dispatchResult });
}
