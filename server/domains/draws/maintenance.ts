import { createClient } from "@supabase/supabase-js";
import { RuntimeConfigStore } from "../../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../../bootstrap/supabase-url";

export const activeSyncJobs = new Set<string>();

export function startDrawMaintenance() {
  let checking = false;
  let reporting = false;
  async function run(reports: boolean) {
    if (reports ? reporting : checking) return;
    if (reports) reporting = true;
    else checking = true;
    try {
      const cfg = await new RuntimeConfigStore().load();
      if (!cfg) return;
      const client = createClient(serverSupabaseUrl(cfg), cfg.service_role_key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const result = reports
        ? await client.rpc("refresh_draw_lab_reports").abortSignal(AbortSignal.timeout(60000))
        : await client
            .rpc("check_draw_workers", { p_active: Array.from(activeSyncJobs) })
            .abortSignal(AbortSignal.timeout(20000));
      if (result.error) throw new Error();
      if (reports) {
        const response = await fetch(serverSupabaseUrl(cfg).replace(/\/+$/, "") + "/functions/v1/ai-runtime", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: cfg.anon_key,
            Authorization: "Bearer " + cfg.service_role_key,
          },
          redirect: "error",
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({ action: "lab_daily" }),
        }).catch(() => null);
        const job = (await response?.json().catch(() => null)) as { status?: string } | null;
        if (!response?.ok || !job?.status) console.error("Nie udało się wykonać analizy dziennej laboratorium.");
      }
      if (!reports && Number(result.data) > 0) console.warn("Przerwane synchronizacje losowań", Number(result.data));
    } catch {
      console.error(
        reports
          ? "Nie udało się odświeżyć raportów laboratorium."
          : "Nie udało się sprawdzić aktywności synchronizacji.",
      );
    } finally {
      if (reports) reporting = false;
      else checking = false;
    }
  }
  void run(false);
  void run(true);
  setInterval(() => void run(false), 60000).unref();
  setInterval(() => void run(true), 300000).unref();
}
