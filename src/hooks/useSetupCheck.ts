import { useEffect, useState } from "react";
import { fetchBootstrapStatus } from "@/lib/bootstrapApi";

type SetupStatus = "loading" | "initialized" | "not_initialized" | "error";

export function useSetupCheck() {
  const [status, setStatus] = useState<SetupStatus>("loading");

  useEffect(() => {
    async function check() {
      try {
        const data = await fetchBootstrapStatus();
        if (data.status === "ready") {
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
