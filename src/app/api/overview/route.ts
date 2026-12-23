import { NextResponse } from "next/server";
import { CATEGORIES } from "@/lib/categories";
import { getSetting, isGlobalKillSwitchActive, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { getSentCountToday } from "@/lib/engine/orchestrator";
import { getAllCircuitSnapshots } from "@/lib/engine/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();

  const totalLeads = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM leads WHERE duplicate_of IS NULL")?.c ?? 0);
  const byStage = queryAll<{ stage: string; count: number }>(
    "SELECT stage, COUNT(*) AS count FROM leads WHERE duplicate_of IS NULL GROUP BY stage"
  );
  const byMode = queryAll<{ mode: string; count: number }>(
    "SELECT mode, COUNT(*) AS count FROM leads WHERE duplicate_of IS NULL GROUP BY mode"
  );
  const byCategoryRaw = queryAll<{ category: string; count: number; avg_score: number }>(
    "SELECT category, COUNT(*) AS count, ROUND(AVG(composite_score)) AS avg_score FROM leads WHERE duplicate_of IS NULL GROUP BY category"
  );
  const byPriority = queryAll<{ priority: string; count: number }>(
    "SELECT priority, COUNT(*) AS count FROM leads WHERE duplicate_of IS NULL GROUP BY priority"
  );

  const byCategory = CATEGORIES.map((cat) => {
    const match = byCategoryRaw.find((r) => r.category === cat.slug);
    return {
      slug: cat.slug,
      name: cat.shortName,
      fullName: cat.name,
      count: Number(match?.count ?? 0),
      avgScore: Number(match?.avg_score ?? 0),
      accentHex: cat.accentHex,
    };
  });

  const pendingQueue = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM approval_queue WHERE status = 'pending'")?.c ?? 0);
  const suppressionCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM suppression_list")?.c ?? 0);
  const outboxCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM outbox_messages")?.c ?? 0);
  const jobsByState = queryAll<{ state: string; count: number }>("SELECT state, COUNT(*) AS count FROM jobs GROUP BY state");

  const actionsSpent = Number(
    queryOne<{ s: number }>("SELECT COALESCE(SUM(amount), 0) AS s FROM credit_ledger WHERE meter_type = 'action'")?.s ?? 0
  );
  const creditsSpent = Number(
    queryOne<{ s: number }>("SELECT COALESCE(SUM(amount), 0) AS s FROM credit_ledger WHERE meter_type = 'data_credit'")?.s ?? 0
  );
  const creditsSaved = Number(
    queryOne<{ s: number }>("SELECT COALESCE(SUM(saved_by_shortcircuit), 0) AS s FROM credit_ledger")?.s ?? 0
  );

  const recentTraces = queryAll(
    `SELECT t.*, l.company_name
     FROM waterfall_traces t
     JOIN leads l ON l.id = t.lead_id
     ORDER BY t.created_at DESC, t.step_order ASC
     LIMIT 12`
  );

  return NextResponse.json({
    totalLeads,
    pendingQueue,
    suppressionCount,
    outboxCount,
    sentToday: getSentCountToday(),
    killSwitch: isGlobalKillSwitchActive(),
    byStage,
    byMode,
    byPriority,
    byCategory,
    jobsByState,
    credits: {
      actionsSpent,
      actionCap: Number(getSetting("monthly_action_cap", "2500")),
      dataCreditsSpent: creditsSpent,
      dataCreditCap: Number(getSetting("monthly_credit_cap", "500")),
      creditsSaved,
    },
    circuitBreakers: getAllCircuitSnapshots(),
    recentTraces,
  });
}
