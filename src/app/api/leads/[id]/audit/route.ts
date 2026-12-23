import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/seed";
import { runWaterfallEnrichment } from "@/lib/enrichment/waterfall";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  try {
    const result = await runWaterfallEnrichment(id, {
      dryRun: false,
      includeLiveAudit: true,
      includeDnsCheck: true,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 404 });
  }
}
