import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/db/seed";
import { runOrchestratorTick } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { error } = await requireApiUser();
  if (error) return error;

  let body: { maxJobs?: number; ignoreSendingWindow?: boolean } = {};
  try {
    body = (await req.json()) as { maxJobs?: number; ignoreSendingWindow?: boolean };
  } catch {
    body = {};
  }
  const result = await runOrchestratorTick({
    maxJobs: body.maxJobs ?? 6,
    ignoreSendingWindow: body.ignoreSendingWindow ?? true,
  });
  return NextResponse.json(result);
}
