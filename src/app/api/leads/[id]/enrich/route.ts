import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { runWaterfallEnrichment } from "@/lib/enrichment/waterfall";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { id } = await context.params;
  const owned = queryOne("SELECT id FROM leads WHERE id = ? AND user_id = ?", [id, user.id]);
  if (!owned) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const dryRun = req.nextUrl.searchParams.get("dryRun") === "true";
  try {
    const result = await runWaterfallEnrichment(id, {
      dryRun,
      includeLiveAudit: true,
      includeDnsCheck: true,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
