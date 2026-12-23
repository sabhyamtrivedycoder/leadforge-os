import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { runWaterfallEnrichment } from "@/lib/enrichment/waterfall";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const maxAudits = Number(process.env.GLOBAL_MAX_AUDIT_PER_HOUR || "40");
  const limited = enforceRouteRateLimit(req, "site_audit", maxAudits, 60 * 60_000, user.id);
  if (limited) return limited;

  const { id } = await context.params;
  const owned = queryOne("SELECT id FROM leads WHERE id = ? AND user_id = ?", [id, user.id]);
  if (!owned) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  try {
    const result = await runWaterfallEnrichment(id, {
      dryRun: false,
      includeLiveAudit: true,
      includeDnsCheck: true,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
