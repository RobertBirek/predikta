import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchBootstrapStatus } from "@/lib/bootstrapApi";

type SetupStatus = "loading" | "initialized" | "not_initialized" | "error";

export function useSetupCheck() {
  const [status, setStatus] = useState<SetupStatus>("loading");

  useEffect(() => {
    async function check() {
      // 1. Primary: query app_setup_config directly via Supabase
      try {
        const { data } = await supabase
          .from("app_setup_config")
          .select("is_initialized")
          .limit(1)
          .maybeSingle();

        if (data?.is_initialized) {
          setStatus("initialized");
          return;
        }
      } catch {
        // Supabase query failed — fall through to bootstrap API
      }

      // 2. Fallback: bootstrap API (for environments with Node server)
      try {
        const resp = await fetchBootstrapStatus();
        if (resp.status === "ready") {
          setStatus("initialized");
        } else {
          setStatus("not_initialized");
        }
      } catch {
        setStatus("not_initialized");
      }
    }

    check();
  }, []);

  return status;
}
