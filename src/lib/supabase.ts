/**
 * Optional Supabase configuration status helper.
 * Built-in hardened scrypt + SQLite session auth is active by default so the app
 * runs securely with zero external accounts required. To switch auth/data to
 * Supabase, configure NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * and server-only SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */
export function getSupabaseStatus() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    configured: Boolean(url && anonKey),
    hasServiceRoleKeyServerOnly: hasServiceKey,
    activeAuthProvider: Boolean(url && anonKey) ? "supabase_ready_hybrid" : "builtin_scrypt_sqlite",
  };
}
