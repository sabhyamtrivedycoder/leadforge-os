import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let sqlClient: NeonQueryFunction<false, false> | null = null;
let schemaPromise: Promise<void> | null = null;

export function getNeonUrl(): string {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();
}

export function hasNeonDb(): boolean {
  return Boolean(getNeonUrl());
}

function getSql(): NeonQueryFunction<false, false> {
  const url = getNeonUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!sqlClient) {
    sqlClient = neon(url);
  }
  return sqlClient;
}

/**
 * Ensures persistent account, session, onboarding, usage ledger, invoice,
 * and webhook deduplication tables exist in Neon Postgres.
 * Safe to call repeatedly across serverless cold starts.
 */
export async function ensureNeonSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
          plan_slug TEXT NOT NULL DEFAULT 'free',
          lead_quota_limit INTEGER NOT NULL DEFAULT 10,
          leads_used INTEGER NOT NULL DEFAULT 0,
          onboarding_completed INTEGER NOT NULL DEFAULT 0,
          billing_mode TEXT NOT NULL DEFAULT 'live',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`;
      await sql`
        CREATE TABLE IF NOT EXISTS user_profiles (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          offering TEXT NOT NULL DEFAULT '',
          offering_type TEXT NOT NULL DEFAULT '',
          target_category TEXT NOT NULL DEFAULT 'local_smb',
          ideal_customer TEXT NOT NULL DEFAULT '',
          target_location TEXT NOT NULL DEFAULT '',
          ticket_size TEXT NOT NULL DEFAULT '',
          preferred_sources_json TEXT NOT NULL DEFAULT '[]',
          priority_signals_json TEXT NOT NULL DEFAULT '[]',
          operating_mode TEXT NOT NULL DEFAULT 'semi_auto',
          completed_at TEXT,
          updated_at TEXT NOT NULL
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS usage_events (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          delta INTEGER NOT NULL,
          balance_after INTEGER NOT NULL,
          note TEXT NOT NULL,
          lead_id TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_events(user_id, created_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY,
          invoice_number TEXT NOT NULL UNIQUE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          plan_slug TEXT NOT NULL,
          billing_interval TEXT NOT NULL,
          currency TEXT NOT NULL,
          amount_cents INTEGER NOT NULL,
          payment_method TEXT NOT NULL,
          billing_name TEXT NOT NULL,
          billing_email TEXT NOT NULL,
          company_tax_id TEXT NOT NULL DEFAULT '',
          idempotency_key TEXT NOT NULL UNIQUE,
          gateway_mode TEXT NOT NULL,
          gateway_order_id TEXT,
          gateway_payment_id TEXT,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_invoices_gateway_order ON invoices(gateway_order_id)`;
      await sql`
        CREATE TABLE IF NOT EXISTS processed_webhooks (
          event_id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          processed_at TEXT NOT NULL
        )
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
}

/**
 * Converts SQLite-style `?` placeholders into Postgres `$1, $2, ...`
 * and executes against Neon HTTP SQL.
 */
function toPgPlaceholders(sqlText: string): string {
  let idx = 0;
  return sqlText.replace(/\?/g, () => `$${++idx}`);
}

export async function neonQueryAll<T = Record<string, unknown>>(
  sqlText: string,
  params: unknown[] = []
): Promise<T[]> {
  await ensureNeonSchema();
  const sql = getSql();
  const rows = await sql.query(toPgPlaceholders(sqlText), params);
  return (rows as T[]) || [];
}

export async function neonQueryOne<T = Record<string, unknown>>(
  sqlText: string,
  params: unknown[] = []
): Promise<T | undefined> {
  const rows = await neonQueryAll<T>(sqlText, params);
  return rows[0];
}

export async function neonExecute(sqlText: string, params: unknown[] = []): Promise<void> {
  await ensureNeonSchema();
  const sql = getSql();
  await sql.query(toPgPlaceholders(sqlText), params);
}
