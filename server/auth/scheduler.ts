import type { IncomingMessage } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { ApiError } from "../backups/errors";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";

const sync = /^POST \/api\/draws\/(sync-current|trigger-sync|sync-prizes|sync-jackpots|sync-highest-wins)$/;
const prune = /^DELETE \/api\/backups\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// PostgREST weryfikuje podpis i termin ważności. RPC sprawdza zakres i aktywnego
// aktora z podpisanego tokenu. Token nie reprezentuje sesji użytkownika.
export async function requireSchedulerActor(req: IncomingMessage, config: BootstrapRuntimeConfig): Promise<string> {
  const token = req.headers.authorization?.match(/^Worker ([^\s]+)$/)?.[1];
  const scope = `${req.method} ${req.url}`;
  if (
    !token ||
    !(sync.test(scope) || scope === "GET /api/backups" || scope === "POST /api/backups/create" || prune.test(scope))
  ) {
    throw new ApiError(403, "forbidden", "Operacja niedostępna dla harmonogramu.");
  }
  const client = createClient(serverSupabaseUrl(config), config.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.rpc("get_scheduler_actor", { p_scope: scope });
  if (error || typeof data !== "string" || !data) {
    throw new ApiError(403, "forbidden", "Nie udało się potwierdzić uprawnień harmonogramu.");
  }
  return data;
}
