import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AVAILABLE_CONNECTORS, type ConnectorId, runConnectorDiscovery } from "@/lib/connectors";
import { ensureSeeded } from "@/lib/db/seed";
import { enqueueJob, insertCandidateLead } from "@/lib/engine/orchestrator";
import type { CategorySlug } from "@/lib/types";

export const dynamic = "force-dynamic";

const DiscoverSchema = z.object({
  connector: z.enum(["overpass", "hackernews", "yc_oss", "github", "sec_edgar"]),
  category: z.string(),
  query: z.string().min(1).max(80),
  location: z.string().max(80).optional(),
  limit: z.number().min(1).max(20).default(8),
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
  const parsed = DiscoverSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid discovery request", details: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;

  const result = await runConnectorDiscovery(d.connector as ConnectorId, {
    category: d.category as CategorySlug,
    query: d.query,
    location: d.location,
    limit: d.limit,
  });

  if (result.error && result.candidates.length === 0) {
    return NextResponse.json(result, { status: 502 });
  }

  let insertedCount = 0;
  let duplicateCount = 0;
  const savedIds: string[] = [];

  if (d.saveResults) {
    for (const cand of result.candidates) {
      const inserted = insertCandidateLead(cand, {
        mode: d.mode,
        provenance: "live_api",
        campaignId: d.campaignId || null,
        skipDuplicates: true,
      });
      if (inserted.lead) {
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
    savedIds,
    warning: result.warning,
    candidates: result.candidates,
  });
}
