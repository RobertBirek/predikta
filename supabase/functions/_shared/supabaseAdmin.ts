// Centralised Supabase client factories for edge functions.
// All edge functions should use these helpers instead of calling createClient
// directly so credential reads and typing stay consistent.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export type AdminClient = SupabaseClient;
export type CallerClient = SupabaseClient;

function readEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

/** Service-role client for trusted server-side operations (bypasses RLS). */
export function createServiceClient(): AdminClient {
  return createClient(readEnv("SUPABASE_URL"), readEnv("SUPABASE_SERVICE_ROLE_KEY"));
}

/** Anon client scoped to the caller's JWT for permission/identity checks. */
export function createCallerClient(authHeader: string): CallerClient {
  return createClient(readEnv("SUPABASE_URL"), readEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: authHeader } },
  });
}
