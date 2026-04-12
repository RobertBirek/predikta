import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type SetupStatus = "loading" | "initialized" | "not_initialized" | "error";

export function useSetupCheck() {
  const [status, setStatus] = useState<SetupStatus>("loading");

  useEffect(() => {
    const cached = sessionStorage.getItem("setup_initialized");
    if (cached === "true") {
      setStatus("initialized");
      return;
    }

    async function check() {
      try {
        const { data, error } = await supabase.functions.invoke("db-management", {
          body: { action: "status" },
        });
        if (error) {
          setStatus("error");
          return;
        }
        if (data?.initialized) {
          sessionStorage.setItem("setup_initialized", "true");
          setStatus("initialized");
        } else {
          setStatus("not_initialized");
        }
      } catch {
        setStatus("error");
      }
    }

    check();
  }, []);

  return status;
}
