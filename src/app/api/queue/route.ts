import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const status = req.nextUrl.searchParams.get("status") || "pending";
  const items = queryAll<{ lead_id: string; [key: string]: unknown }>(
    `SELECT q.*, l.company_name, l.canonical_domain, l.contact_name, l.contact_role,
            l.email, l.email_status, l.category, l.sub_niche, l.location, l.priority,
            l.composite_score, l.fit_score, l.gap_score, l.intent_score, l.mode, l.provenance
     FROM approval_queue q
     JOIN leads l ON l.id = q.lead_id
     WHERE l.user_id = ? AND q.status = ?
     ORDER BY l.composite_score DESC, q.created_at DESC`,
    [user.id, status]
  );

  const enriched = items.map((item) => {
    const audit = queryOne(
      "SELECT http_status, ttfb_ms, html_kb, tech_stack, ssl_error, flaws_json, dmarc_policy, spf_present FROM lead_audits WHERE lead_id = ? ORDER BY audited_at DESC LIMIT 1",
      [item.lead_id]
    );
    return { ...item, latest_audit: audit || null };
  });

  return NextResponse.json({ items: enriched, total: enriched.length });
}
