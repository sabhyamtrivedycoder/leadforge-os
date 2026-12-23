import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { CATEGORIES } from "@/lib/categories";
import { getSetting, isGlobalKillSwitchActive, queryAll, queryOne } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { getAllCircuitSnapshots } from "@/lib/engine/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const totalLeads = Number(
    queryOne<{ c: number }>(
      "SELECT COUNT(*) AS c FROM leads WHERE user_id = ? AND duplicate_of IS NULL",
      [user.id]
    )?.c ?? 0
  );
  const byStage = queryAll<{ stage: string; count: number }>(
    "SELECT stage, COUNT(*) AS count FROM leads WHERE user_id = ? AND duplicate_of IS NULL GROUP BY stage",
    [user.id]
  );
  const byMode = queryAll<{ mode: string; count: number }>(
    "SELECT mode, COUNT(*) AS count FROM leads WHERE user_id = ? AND duplicate_of IS NULL GROUP BY mode",
    [user.id]
  );
  const byCategoryRaw = queryAll<{ category: string; count: number; avg_score: number }>(
    "SELECT category, COUNT(*) AS count, ROUND(AVG(composite_score)) AS avg_score FROM leads WHERE user_id = ? AND duplicate_of IS NULL GROUP BY category",
    [user.id]
  );
  const byPriority = queryAll<{ priority: string; count: number }>(
    "SELECT priority, COUNT(*) AS count FROM leads WHERE user_id = ? AND duplicate_of IS NULL GROUP BY priority",
    [user.id]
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

  const pendingQueue = Number(
    queryOne<{ c: number }>(
      `SELECT COUNT(*) AS c FROM approval_queue q
       JOIN leads l ON l.id = q.lead_id
       WHERE l.user_id = ? AND q.status = 'pending'`,
      [user.id]
    )?.c ?? 0
  );
  const suppressionCount = Number(
    queryOne<{ c: number }>(
      "SELECT COUNT(*) AS c FROM suppression_list WHERE user_id = ?",
      [user.id]
    )?.c ?? 0
  );
  const outboxCount = Number(
    queryOne<{ c: number }>(
      `SELECT COUNT(*) AS c FROM outbox_messages m
       JOIN leads l ON l.id = m.lead_id
       WHERE l.user_id = ?`,
      [user.id]
    )?.c ?? 0
  );
  const jobsByState = queryAll<{ state: string; count: number }>(
    `SELECT j.state, COUNT(*) AS count FROM jobs j
     LEFT JOIN leads l ON l.id = j.lead_id
     WHERE l.user_id = ? GROUP BY j.state`,
    [user.id]
  );

  const actionsSpent = Number(
    queryOne<{ s: number }>(
      `SELECT COALESCE(SUM(c.amount), 0) AS s FROM credit_ledger c
       JOIN leads l ON l.id = c.lead_id
       WHERE l.user_id = ? AND c.meter_type = 'action'`,
      [user.id]
    )?.s ?? 0
  );
  const creditsSpent = Number(
    queryOne<{ s: number }>(
      `SELECT COALESCE(SUM(c.amount), 0) AS s FROM credit_ledger c
       JOIN leads l ON l.id = c.lead_id
       WHERE l.user_id = ? AND c.meter_type = 'data_credit'`,
      [user.id]
    )?.s ?? 0
  );
  const creditsSaved = Number(
    queryOne<{ s: number }>(
      `SELECT COALESCE(SUM(c.saved_by_shortcircuit), 0) AS s FROM credit_ledger c
       JOIN leads l ON l.id = c.lead_id
       WHERE l.user_id = ?`,
      [user.id]
    )?.s ?? 0
  );

  const recentTraces = queryAll(
    `SELECT t.*, l.company_name
     FROM waterfall_traces t
     JOIN leads l ON l.id = t.lead_id
     WHERE l.user_id = ?
     ORDER BY t.created_at DESC, t.step_order ASC
     LIMIT 10`,
    [user.id]
  );

  const profile = queryOne("SELECT * FROM user_profiles WHERE user_id = ?", [user.id]);

  return NextResponse.json({
    user,
    profile: profile || null,
    totalLeads,
    pendingQueue,
    suppressionCount,
    outboxCount,
    killSwitch: isGlobalKillSwitchActive(),
    byStage,
    byMode,
    byPriority,
    byCategory,
    jobsByState,
    credits: {
      actionsSpent,
      actionCap: Number(getSetting("monthly_action_cap", "1000")),
      dataCreditsSpent: creditsSpent,
      dataCreditCap: Number(getSetting("monthly_credit_cap", "100")),
      creditsSaved,
    },
    circuitBreakers: getAllCircuitSnapshots(),
    recentTraces,
  });
}
