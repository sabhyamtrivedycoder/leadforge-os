import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { consumeLeadQuota, getUserRemainingLeads, requireApiUser } from "@/lib/auth";
import { AVAILABLE_CONNECTORS, type ConnectorId, runConnectorDiscovery } from "@/lib/connectors";
import { ensureSeeded } from "@/lib/db/seed";
import { enqueueJob, insertCandidateLead } from "@/lib/engine/orchestrator";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";
import type { CategorySlug } from "@/lib/types";

export const dynamic = "force-dynamic";

const DiscoverSchema = z.object({
  connector: z.enum(["overpass", "hackernews", "yc_oss", "github", "sec_edgar"]),
  category: z.string(),
  query: z.string().min(1).max(80),
  location: z.string().max(80).optional(),
  limit: z.number().min(1).max(20).default(5),
  mode: z.enum(["manual", "semi_auto", "auto"]).default("semi_auto"),
  saveResults: z.boolean().default(true),
  autoEnqueue: z.boolean().default(true),
  campaignId: z.string().optional().nullable(),
});

export async function GET() {
  return NextResponse.json({ connectors: AVAILABLE_CONNECTORS });
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const maxPerHour = Number(process.env.GLOBAL_MAX_DISCOVER_PER_HOUR || "60");
  const limited = enforceRouteRateLimit(req, "discover", maxPerHour, 60 * 60_000, user.id);
  if (limited) return limited;

  const parsed = DiscoverSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid discovery request", details: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;

  const remainingBefore = getUserRemainingLeads(user.id);
  if (d.saveResults && remainingBefore <= 0) {
    return NextResponse.json(
      {
        error: `No lead credits remaining (${user.leads_used}/${user.lead_quota_limit}). Upgrade on /pricing to discover more leads.`,
        code: "QUOTA_EXCEEDED",
      },
      { status: 402 }
    );
  }

  const effectiveLimit = d.saveResults ? Math.min(d.limit, remainingBefore) : d.limit;

  const result = await runConnectorDiscovery(d.connector as ConnectorId, {
    category: d.category as CategorySlug,
    query: d.query,
    location: d.location,
    limit: effectiveLimit,
  });

  if (result.error && result.candidates.length === 0) {
    return NextResponse.json(result, { status: 502 });
  }

  let insertedCount = 0;
  let duplicateCount = 0;
  let quotaStopped = false;
  const savedIds: string[] = [];

  if (d.saveResults) {
    for (const cand of result.candidates) {
      if (getUserRemainingLeads(user.id) <= 0) {
        quotaStopped = true;
        break;
      }
      const inserted = insertCandidateLead(cand, {
        userId: user.id,
        mode: d.mode,
        provenance: "live_api",
        campaignId: d.campaignId || null,
        skipDuplicates: true,
      });
      if (inserted.lead) {
        consumeLeadQuota(user.id, 1, `Live discovery (${result.connector}): ${cand.company_name}`, inserted.lead.id);
        insertedCount++;
        savedIds.push(inserted.lead.id);
        if (d.autoEnqueue && d.mode !== "manual") {
          enqueueJob({
            campaignId: d.campaignId || null,
            leadId: inserted.lead.id,
            jobType: "enrich_waterfall",
            idempotencySeed: "discover_v1",
          });
        }
      } else {
        duplicateCount++;
      }
    }
  }

  return NextResponse.json({
    connector: result.connector,
    latencyMs: result.latencyMs,
    foundCount: result.candidates.length,
    insertedCount,
    duplicateCount,
    quotaStopped,
    remainingLeads: getUserRemainingLeads(user.id),
    savedIds,
    warning: result.warning,
    candidates: result.candidates,
  });
}
