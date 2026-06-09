import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchBootstrapStatus } from "@/lib/bootstrapApi";

type SetupStatus = "loading" | "initialized" | "not_initialized" | "error";

export function useSetupCheck() {
  const [status, setStatus] = useState<SetupStatus>("loading");

  useEffect(() => {
    async function check() {
      // 1. Primary: call SECURITY DEFINER RPC that returns only the
      //    boolean initialization status. This avoids exposing
      //    infrastructure details (host/port/db name) to anonymous users.
      try {
        const { data } = await supabase.rpc("get_setup_status" as never);

        if (data === true) {
          setStatus("initialized");
          return;
        }
      } catch {
        // RPC failed — fall through to bootstrap API
      }

      // 2. Fallback: bootstrap API (for environments with Node server)
      try {
        const resp = await fetchBootstrapStatus();
        if (resp.status === "ready") {
          setStatus("initialized");
        } else if (resp.status === "needs_setup") {
          setStatus("not_initialized");
        } else {
          setStatus("error");
        }
      } catch {
        setStatus("error");
      }
    }

    check();
  }, []);

  return status;
}
