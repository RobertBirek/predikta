import type { BootstrapConnectionInput, BootstrapRuntimeConfig } from "./types";

export function serverSupabaseUrl(config: Pick<BootstrapConnectionInput | BootstrapRuntimeConfig, "supabase_url">): string {
  return process.env.SUPABASE_INTERNAL_URL?.trim() || config.supabase_url;
}
