import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { execute, getSetting, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { generateGroundedDraft } from "@/lib/engine/personalizer";
import type { LeadAuditRecord, LeadRecord, WaterfallTraceRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const PatchLeadSchema = z.object({
  stage: z.enum(["discovered", "audited", "qualified", "pending_approval", "approved", "sequenced", "replied", "won", "suppressed"]).optional(),
  mode: z.enum(["manual", "semi_auto", "auto"]).optional(),
  priority: z.enum(["P0", "P1", "P2", "P3"]).optional(),
  notes: z.string().max(2000).optional().nullable(),
  contact_name: z.string().max(100).optional().nullable(),
  contact_role: z.string().max(100).optional().nullable(),
  email: z.string().max(150).optional().nullable(),
  phone: z.string().max(60).optional().nullable(),
  suppressed: z.number().min(0).max(1).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  const lead = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [id]);
  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const audits = queryAll<LeadAuditRecord>(
    "SELECT * FROM lead_audits WHERE lead_id = ? ORDER BY audited_at DESC LIMIT 5",
    [id]
  );
  const traces = queryAll<WaterfallTraceRecord>(
    "SELECT * FROM waterfall_traces WHERE lead_id = ? ORDER BY created_at DESC, step_order ASC LIMIT 25",
    [id]
  );

  const senderName = getSetting("sender_name", "Sabhyam Trivedy");
  const senderOrg = getSetting("sender_org", "LeadForge Studio");
  const physicalAddress = getSetting("physical_address", "Sector 50, Gurugram, Haryana, India");

  const drafts = {
    email: generateGroundedDraft({ lead, audit: audits[0], channel: "email", senderName, senderOrg, physicalAddress }),
    whatsapp: generateGroundedDraft({ lead, audit: audits[0], channel: "whatsapp", senderName, senderOrg, physicalAddress }),
    linkedin: generateGroundedDraft({ lead, audit: audits[0], channel: "linkedin", senderName, senderOrg, physicalAddress }),
  };

  return NextResponse.json({ lead, audits, traces, drafts });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  const existing = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [id]);
  if (!existing) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const parsed = PatchLeadSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload", details: parsed.error.flatten() }, { status: 400 });
  }

  const fields: string[] = [];
  const params: Array<string | number | null> = [];
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) {
      fields.push(`${k} = ?`);
      params.push(v);
    }
  }
  fields.push("updated_at = ?");
  params.push(new Date().toISOString());
  params.push(id);

  execute(`UPDATE leads SET ${fields.join(", ")} WHERE id = ?`, params);
  const updated = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [id]);
  return NextResponse.json({ lead: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  const res = execute("DELETE FROM leads WHERE id = ?", [id]);
  if (Number(res.changes) === 0) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
