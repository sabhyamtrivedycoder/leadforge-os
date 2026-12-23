import { execute, queryOne } from "@/lib/db/client";
import { PLANS } from "@/lib/pricing";

/**
 * Ensures only real system configuration (plans catalog) exists.
 * Strictly NO fake leads, NO fake audits, NO fake outbox records.
 */
export function ensurePlansCatalog(): void {
  for (const p of PLANS) {
    execute(
      `INSERT INTO plans (slug, name, monthly_price_usd, lead_limit, tagline, features_json, allows_autopilot, allows_webhooks, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         name = excluded.name,
         monthly_price_usd = excluded.monthly_price_usd,
         lead_limit = excluded.lead_limit,
         tagline = excluded.tagline,
         features_json = excluded.features_json,
         allows_autopilot = excluded.allows_autopilot,
         allows_webhooks = excluded.allows_webhooks,
         sort_order = excluded.sort_order`,
      [
        p.slug,
        p.name,
        p.monthlyPriceUsd,
        p.leadLimit,
        p.tagline,
        JSON.stringify(p.features),
        p.allowsAutopilot ? 1 : 0,
        p.allowsWebhooks ? 1 : 0,
        p.sortOrder,
      ]
    );
  }
}

export function ensureSeeded(): { seeded: boolean } {
  ensurePlansCatalog();
  const hasSettings = queryOne("SELECT key FROM settings WHERE key = 'global_kill_switch'");
  if (!hasSettings) {
    const now = new Date().toISOString();
    execute(
      "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('global_kill_switch', 'false', ?)",
      [now]
    );
    execute(
      "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('sender_org', 'LeadForge', ?)",
      [now]
    );
    execute(
      "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('monthly_action_cap', '1000', ?)",
      [now]
    );
    execute(
      "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('monthly_credit_cap', '100', ?)",
      [now]
    );
  }
  return { seeded: false };
}
