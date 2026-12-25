import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db/client";
import { hasNeonDb, neonExecute, neonQueryOne } from "@/lib/db/neon";
import { ensurePlansCatalog } from "@/lib/db/seed";
import { getPlan } from "@/lib/pricing";
import { createId } from "@/lib/security/crypto";

export const SESSION_COOKIE_NAME = "lf_session";
const SESSION_TTL_DAYS = 14;

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  plan_slug: "free" | "starter" | "pro";
  lead_quota_limit: number;
  leads_used: number;
  leads_remaining: number;
  onboarding_completed: boolean;
  created_at: string;
}

interface RawUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role?: string;
  plan_slug: string;
  lead_quota_limit: number;
  leads_used: number;
  onboarding_completed: number;
  created_at: string;
}

export function normalizeAuthEmail(email: string): string {
  // NFKC normalization prevents Unicode homograph/account-hijack collisions
  return email.normalize("NFKC").trim().toLowerCase();
}

export function hashPassword(password: string): string {
  if (Buffer.byteLength(password, "utf8") > 256) {
    throw new Error("Password exceeds maximum allowed length.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (Buffer.byteLength(password, "utf8") > 256) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hexHash, "hex");
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function toSafeUser(row: RawUserRow): SafeUser {
  const limit = Number(row.lead_quota_limit);
  const used = Number(row.leads_used);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "admin" ? "admin" : "user",
    plan_slug: (row.plan_slug as SafeUser["plan_slug"]) || "free",
    lead_quota_limit: limit,
    leads_used: used,
    leads_remaining: Math.max(0, limit - used),
    onboarding_completed: Boolean(row.onboarding_completed),
    created_at: row.created_at,
  };
}

export function createUserAccount(input: {
  name: string;
  email: string;
  password: string;
}): SafeUser {
  ensurePlansCatalog();
  const normalizedEmail = normalizeAuthEmail(input.email);
  const existing = queryOne("SELECT id FROM users WHERE email = ?", [normalizedEmail]);
  if (existing) {
    throw new Error("An account with this email already exists.");
  }

  const freePlan = getPlan("free");
  const id = createId("usr");
  const now = new Date().toISOString();
  const passwordHash = hashPassword(input.password);
  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const role: "admin" | "user" = adminEmail && normalizedEmail === adminEmail ? "admin" : "user";

  execute(
    `INSERT INTO users (
       id, email, name, password_hash, role, plan_slug, lead_quota_limit, leads_used,
       onboarding_completed, billing_mode, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 'sandbox', ?, ?)`,
    [id, normalizedEmail, input.name.trim(), passwordHash, role, freePlan.slug, freePlan.leadLimit, now, now]
  );

  // Grant 10 free leads transparently in usage_events ledger
  execute(
    `INSERT INTO usage_events (id, user_id, event_type, delta, balance_after, note, lead_id, created_at)
     VALUES (?, ?, 'free_grant', ?, ?, ?, NULL, ?)`,
    [
      createId("usg"),
      id,
      freePlan.leadLimit,
      freePlan.leadLimit,
      "Welcome grant: 10 free leads on signup",
      now,
    ]
  );

  const row = queryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [id])!;
  return toSafeUser(row);
}

export function authenticateUser(email: string, password: string): SafeUser | null {
  ensurePlansCatalog();
  const normalizedEmail = normalizeAuthEmail(email);
  const row = queryOne<RawUserRow>("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return toSafeUser(row);
}

export function createSessionToken(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = expires.toISOString();

  execute(
    `INSERT INTO sessions (id, token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [createId("ses"), tokenHash, userId, expiresAt, now.toISOString()]
  );

  return { token, expiresAt };
}

export function getUserBySessionToken(rawToken: string | undefined | null): SafeUser | null {
  if (!rawToken) return null;
  ensurePlansCatalog();
  const tokenHash = hashSessionToken(rawToken);
  const row = queryOne<RawUserRow & { expires_at: string }>(
    `SELECT u.*, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    execute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  return toSafeUser(row);
}

export function deleteSessionByToken(rawToken: string | undefined | null): void {
  if (!rawToken) return;
  execute("DELETE FROM sessions WHERE token_hash = ?", [hashSessionToken(rawToken)]);
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (hasNeonDb()) {
      return await getUserBySessionTokenAsync(token);
    }
    return getUserBySessionToken(token);
  } catch {
    return null;
  }
}

export async function requireApiUser(): Promise<
  { user: SafeUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Authentication required. Please log in." }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export async function requireAdminApiUser(): Promise<
  { user: SafeUser; error: null } | { user: null; error: NextResponse }
> {
  const auth = await requireApiUser();
  if (auth.error) return auth;
  if (auth.user.role !== "admin") {
    return {
      user: null,
      error: NextResponse.json({ error: "Forbidden: admin privileges required." }, { status: 403 }),
    };
  }
  return auth;
}

export function attachSessionCookie(res: NextResponse, token: string, expiresAt: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && process.env.FORCE_SECURE_COOKIE === "true",
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function getUserRemainingLeads(userId: string): number {
  const row = queryOne<{ lead_quota_limit: number; leads_used: number }>(
    "SELECT lead_quota_limit, leads_used FROM users WHERE id = ?",
    [userId]
  );
  if (!row) return 0;
  return Math.max(0, Number(row.lead_quota_limit) - Number(row.leads_used));
}

export function consumeLeadQuota(
  userId: string,
  count: number,
  note: string,
  leadId?: string | null
): { allowed: boolean; remaining: number } {
  const row = queryOne<{ lead_quota_limit: number; leads_used: number }>(
    "SELECT lead_quota_limit, leads_used FROM users WHERE id = ?",
    [userId]
  );
  if (!row) return { allowed: false, remaining: 0 };
  const limit = Number(row.lead_quota_limit);
  const used = Number(row.leads_used);
  const remaining = limit - used;
  if (remaining < count) {
    return { allowed: false, remaining: Math.max(0, remaining) };
  }

  const nextUsed = used + count;
  const balanceAfter = limit - nextUsed;
  const now = new Date().toISOString();
  execute("UPDATE users SET leads_used = ?, updated_at = ? WHERE id = ?", [nextUsed, now, userId]);
  execute(
    `INSERT INTO usage_events (id, user_id, event_type, delta, balance_after, note, lead_id, created_at)
     VALUES (?, ?, 'lead_consumed', ?, ?, ?, ?, ?)`,
    [createId("usg"), userId, -count, balanceAfter, note, leadId ?? null, now]
  );
  return { allowed: true, remaining: balanceAfter };
}

export function changeUserPlan(userId: string, planSlug: string): SafeUser {
  ensurePlansCatalog();
  const plan = getPlan(planSlug);
  const now = new Date().toISOString();
  const row = queryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [userId]);
  if (!row) throw new Error("User not found");

  const nextLimit = plan.leadLimit;
  const nextUsed = plan.slug === "free" ? Math.min(Number(row.leads_used), nextLimit) : 0;
  const balanceAfter = Math.max(0, nextLimit - nextUsed);

  execute(
    `UPDATE users SET plan_slug = ?, lead_quota_limit = ?, leads_used = ?, updated_at = ? WHERE id = ?`,
    [plan.slug, nextLimit, nextUsed, now, userId]
  );
  execute(
    `INSERT INTO usage_events (id, user_id, event_type, delta, balance_after, note, lead_id, created_at)
     VALUES (?, ?, 'plan_upgrade', ?, ?, ?, NULL, ?)`,
    [
      createId("usg"),
      userId,
      nextLimit,
      balanceAfter,
      `Switched to ${plan.name} plan (${plan.leadLimit} leads) [sandbox billing]`,
      now,
    ]
  );

  const updated = queryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [userId])!;
  return toSafeUser(updated);
}

/* ==================== ASYNC DUAL-MODE (NEON POSTGRES + SQLITE) ==================== */

export async function findUserByEmailAsync(email: string): Promise<SafeUser | null> {
  const normalizedEmail = normalizeAuthEmail(email);
  if (hasNeonDb()) {
    const row = await neonQueryOne<RawUserRow>("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
    return row ? toSafeUser(row) : null;
  }
  ensurePlansCatalog();
  const row = queryOne<RawUserRow>("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
  return row ? toSafeUser(row) : null;
}

export async function createUserAccountAsync(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SafeUser> {
  if (!hasNeonDb()) return createUserAccount(input);

  const normalizedEmail = normalizeAuthEmail(input.email);
  const existing = await neonQueryOne("SELECT id FROM users WHERE email = ?", [normalizedEmail]);
  if (existing) {
    throw new Error("An account with this email already exists.");
  }

  const freePlan = getPlan("free");
  const id = createId("usr");
  const now = new Date().toISOString();
  const passwordHash = hashPassword(input.password);
  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const role: "admin" | "user" = adminEmail && normalizedEmail === adminEmail ? "admin" : "user";

  await neonExecute(
    `INSERT INTO users (
       id, email, name, password_hash, role, plan_slug, lead_quota_limit, leads_used,
       onboarding_completed, billing_mode, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 'live', ?, ?)`,
    [id, normalizedEmail, input.name.trim(), passwordHash, role, freePlan.slug, freePlan.leadLimit, now, now]
  );

  await neonExecute(
    `INSERT INTO usage_events (id, user_id, event_type, delta, balance_after, note, lead_id, created_at)
     VALUES (?, ?, 'free_grant', ?, ?, ?, NULL, ?)`,
    [
      createId("usg"),
      id,
      freePlan.leadLimit,
      freePlan.leadLimit,
      "Welcome grant: 10 free leads on signup",
      now,
    ]
  );

  const row = (await neonQueryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [id]))!;
  return toSafeUser(row);
}

export async function authenticateUserAsync(email: string, password: string): Promise<SafeUser | null> {
  if (!hasNeonDb()) return authenticateUser(email, password);
  const normalizedEmail = normalizeAuthEmail(email);
  const row = await neonQueryOne<RawUserRow>("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return toSafeUser(row);
}

export async function createSessionTokenAsync(userId: string): Promise<{ token: string; expiresAt: string }> {
  if (!hasNeonDb()) return createSessionToken(userId);
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await neonExecute(
    `INSERT INTO sessions (id, token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [createId("ses"), tokenHash, userId, expiresAt, now.toISOString()]
  );
  return { token, expiresAt };
}

export async function getUserBySessionTokenAsync(rawToken: string | undefined | null): Promise<SafeUser | null> {
  if (!rawToken) return null;
  if (!hasNeonDb()) return getUserBySessionToken(rawToken);
  const tokenHash = hashSessionToken(rawToken);
  const row = await neonQueryOne<RawUserRow & { expires_at: string }>(
    `SELECT u.*, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await neonExecute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  return toSafeUser(row);
}

export async function deleteSessionByTokenAsync(rawToken: string | undefined | null): Promise<void> {
  if (!rawToken) return;
  if (!hasNeonDb()) return deleteSessionByToken(rawToken);
  await neonExecute("DELETE FROM sessions WHERE token_hash = ?", [hashSessionToken(rawToken)]);
}

export async function changeUserPlanAsync(userId: string, planSlug: string): Promise<SafeUser> {
  if (!hasNeonDb()) return changeUserPlan(userId, planSlug);
  const plan = getPlan(planSlug);
  const now = new Date().toISOString();
  const row = await neonQueryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [userId]);
  if (!row) throw new Error("User not found");

  const nextLimit = plan.leadLimit;
  const nextUsed = plan.slug === "free" ? Math.min(Number(row.leads_used), nextLimit) : 0;
  const balanceAfter = Math.max(0, nextLimit - nextUsed);

  await neonExecute(
    `UPDATE users SET plan_slug = ?, lead_quota_limit = ?, leads_used = ?, updated_at = ? WHERE id = ?`,
    [plan.slug, nextLimit, nextUsed, now, userId]
  );
  await neonExecute(
    `INSERT INTO usage_events (id, user_id, event_type, delta, balance_after, note, lead_id, created_at)
     VALUES (?, ?, 'plan_upgrade', ?, ?, ?, NULL, ?)`,
    [
      createId("usg"),
      userId,
      nextLimit,
      balanceAfter,
      `Switched to ${plan.name} plan (${plan.leadLimit} leads)`,
      now,
    ]
  );

  const updated = (await neonQueryOne<RawUserRow>("SELECT * FROM users WHERE id = ?", [userId]))!;
  return toSafeUser(updated);
}
