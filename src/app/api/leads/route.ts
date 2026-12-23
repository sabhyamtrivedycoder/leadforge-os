import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { consumeLeadQuota, requireApiUser } from "@/lib/auth";
import { execute, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { enqueueJob, insertCandidateLead } from "@/lib/engine/orchestrator";
import type { CategorySlug, LeadRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const CreateLeadSchema = z.object({
  company_name: z.string().min(1).max(120),
  website_url: z.string().optional().nullable(),
  contact_name: z.string().optional().nullable(),
  contact_role: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  category: z.string().default("local_smb"),
  sub_niche: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  ticket_estimate: z.string().optional().nullable(),
  mode: z.enum(["manual", "semi_auto", "auto"]).default("manual"),
  campaign_id: z.string().optional().nullable(),
  skip_duplicates: z.boolean().default(false),
  auto_enqueue: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const search = (sp.get("search") || "").trim();
  const category = (sp.get("category") || "").trim();
  const mode = (sp.get("mode") || "").trim();
  const stage = (sp.get("stage") || "").trim();
  const priority = (sp.get("priority") || "").trim();
  const emailStatus = (sp.get("email_status") || "").trim();
  const provenance = (sp.get("provenance") || "").trim();
  const sortBy = sp.get("sort") || "composite_score";

  const where: string[] = ["user_id = ?"];
  const params: Array<string | number> = [user.id];

  if (search) {
    where.push("(company_name LIKE ? OR canonical_domain LIKE ? OR contact_name LIKE ? OR email LIKE ? OR sub_niche LIKE ? OR location LIKE ?)");
    const like = `%${search}%`;
    params.push(like, like, like, like, like, like);
  }
  if (category) {
    where.push("category = ?");
    params.push(category);
  }
  if (mode) {
    where.push("mode = ?");
    params.push(mode);
  }
  if (stage) {
    where.push("stage = ?");
    params.push(stage);
  }
  if (priority) {
    where.push("priority = ?");
    params.push(priority);
  }
  if (emailStatus) {
    where.push("email_status = ?");
    params.push(emailStatus);
  }
  if (provenance) {
    where.push("provenance = ?");
    params.push(provenance);
  }

  const allowedSorts: Record<string, string> = {
    composite_score: "composite_score DESC",
    gap_score: "gap_score DESC",
    fit_score: "fit_score DESC",
    intent_score: "intent_score DESC",
    created_at: "created_at DESC",
    company_name: "company_name ASC",
  };
  const orderClause = allowedSorts[sortBy] || "composite_score DESC";

  const leads = queryAll<LeadRecord>(
    `SELECT * FROM leads WHERE ${where.join(" AND ")} ORDER BY ${orderClause} LIMIT 300`,
    params
  );

  const enriched = leads.map((l) => {
    const audit = queryOne(
      "SELECT http_status, ttfb_ms, html_kb, tech_stack, ssl_error, mx_valid, spf_present, spf_lookup_count, dmarc_policy, flaws_json FROM lead_audits WHERE lead_id = ? ORDER BY audited_at DESC LIMIT 1",
      [l.id]
    );
    return { ...l, latest_audit: audit || null };
  });

  return NextResponse.json({
    leads: enriched,
    total: enriched.length,
    quota: {
      plan: user.plan_slug,
      limit: user.lead_quota_limit,
      used: user.leads_used,
      remaining: user.leads_remaining,
    },
  });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  try {
    const parsed = CreateLeadSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid lead input", details: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;

    // Enforce plan quota strictly server-side
    if (user.leads_remaining < 1) {
      return NextResponse.json(
        {
          error: `Lead quota reached (${user.leads_used}/${user.lead_quota_limit} used). Upgrade your plan on /pricing to add more leads.`,
          code: "QUOTA_EXCEEDED",
        },
        { status: 402 }
      );
    }

    const inserted = insertCandidateLead(
      {
        company_name: d.company_name,
        website_url: d.website_url || null,
        contact_name: d.contact_name || null,
        contact_role: d.contact_role || null,
        email: d.email || null,
        phone: d.phone || null,
        social_links: {},
        category: d.category as CategorySlug,
        sub_niche: d.sub_niche || null,
        location: d.location || null,
        country: d.country || null,
        ticket_estimate: d.ticket_estimate || null,
        source_type: "Manual Entry",
        signals: [],
      },
      {
        userId: user.id,
        mode: d.mode,
        provenance: "manual",
        campaignId: d.campaign_id || null,
        skipDuplicates: d.skip_duplicates,
      }
    );

    if (!inserted.lead) {
      return NextResponse.json(
        { error: "Duplicate lead skipped", duplicateOf: inserted.duplicateOf, duplicateReason: inserted.duplicateReason },
        { status: 409 }
      );
    }

    const quotaRes = consumeLeadQuota(user.id, 1, `Manual lead: ${d.company_name}`, inserted.lead.id);

    if (d.auto_enqueue || d.mode !== "manual") {
      enqueueJob({
        campaignId: d.campaign_id || null,
        leadId: inserted.lead.id,
        jobType: "enrich_waterfall",
        idempotencySeed: "create_v1",
      });
    }

    return NextResponse.json(
      { lead: inserted.lead, remaining: quotaRes.remaining },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const body = (await req.json()) as {
    ids?: string[];
    stage?: string;
    mode?: string;
    priority?: string;
  };
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return NextResponse.json({ error: "No lead IDs provided" }, { status: 400 });
  }
  const now = new Date().toISOString();
  const updates: string[] = ["updated_at = ?"];
  const params: Array<string> = [now];
  if (body.stage) {
    updates.push("stage = ?");
    params.push(body.stage);
  }
  if (body.mode) {
    updates.push("mode = ?");
    params.push(body.mode);
  }
  if (body.priority) {
    updates.push("priority = ?");
    params.push(body.priority);
  }

  for (const id of body.ids) {
    execute(`UPDATE leads SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`, [...params, id, user.id]);
  }
  return NextResponse.json({ updated: body.ids.length });
}
