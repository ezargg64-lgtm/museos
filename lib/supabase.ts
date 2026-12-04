import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * Owner emails allowed to log in, from NEXT_PUBLIC_OWNER_EMAILS
 * (comma-separated). Must match the is_owner() allowlist in the
 * Supabase migration. Empty means nobody can log in.
 */
export const OWNER_ALLOWLIST = (process.env.NEXT_PUBLIC_OWNER_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

let browserClient: SupabaseClient | null = null;

/** Browser client for the owner dashboard. Null when env is not configured. */
export function getSupabase(): SupabaseClient | null {
  if (!isConfigured) return null;
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return browserClient;
}

/** Anonymous client used server-side to proxy agent RPC calls. */
export function getAnonServerClient(): SupabaseClient | null {
  if (!isConfigured) return null;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
