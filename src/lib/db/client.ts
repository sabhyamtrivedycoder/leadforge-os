import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { SCHEMA_SQL } from "@/lib/db/schema";

export type RowObject = Record<string, unknown>;

let dbInstance: DatabaseSync | null = null;
let initialized = false;

export function getDbPath(): string {
  if (process.env.LEADFORGE_DB_PATH) {
    return process.env.LEADFORGE_DB_PATH;
  }
  return path.join(process.cwd(), "data", "leadforge.db");
}

function toPlainObject(row: Record<string, unknown> | undefined): RowObject | undefined {
  if (!row) return undefined;
  return { ...row };
}

function ensureMigrations(db: DatabaseSync): void {
  const cols = db.prepare("PRAGMA table_info(invoices)").all() as Array<{ name?: string }>;
  const names = new Set(cols.map((c) => String(c.name || "")));
  if (!names.has("gateway_order_id")) {
    db.exec("ALTER TABLE invoices ADD COLUMN gateway_order_id TEXT");
  }
  if (!names.has("gateway_payment_id")) {
    db.exec("ALTER TABLE invoices ADD COLUMN gateway_payment_id TEXT");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_invoices_gateway_order ON invoices(gateway_order_id)");
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    const dbPath = getDbPath();
    if (dbPath !== ":memory:") {
      const dir = path.dirname(dbPath);
      fs.mkdirSync(dir, { recursive: true });
    }
    dbInstance = new DatabaseSync(dbPath);
    dbInstance.exec(SCHEMA_SQL);
    ensureMigrations(dbInstance);
    initialized = true;
  } else if (!initialized) {
    dbInstance.exec(SCHEMA_SQL);
    ensureMigrations(dbInstance);
    initialized = true;
  }
  return dbInstance;
}

export function resetDbForTests(dbPath = ":memory:"): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during test teardown
    }
  }
  process.env.LEADFORGE_DB_PATH = dbPath;
  dbInstance = new DatabaseSync(dbPath);
  dbInstance.exec(SCHEMA_SQL);
  initialized = true;
  return dbInstance;
}

export function queryAll<T = RowObject>(sql: string, params: SQLInputValue[] = []): T[] {
  const db = getDb();
  const rows = db.prepare(sql).all(...params);
  return rows.map((r) => ({ ...r }) as T);
}

export function queryOne<T = RowObject>(sql: string, params: SQLInputValue[] = []): T | undefined {
  const db = getDb();
  const row = db.prepare(sql).get(...params);
  return toPlainObject(row) as T | undefined;
}

export function execute(sql: string, params: SQLInputValue[] = []) {
  const db = getDb();
  return db.prepare(sql).run(...params);
}

export function getSetting(key: string, fallback = ""): string {
  const row = queryOne<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]);
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  execute(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value, now]
  );
}

export function isGlobalKillSwitchActive(): boolean {
  return getSetting("global_kill_switch", "false") === "true";
}
