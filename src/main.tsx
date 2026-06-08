import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { fetchBootstrapStatus } from "@/lib/bootstrapApi";
import { configureSupabaseClient } from "@/integrations/supabase/client";
import { initializeAnalytics } from "@/lib/analytics";
import { isModuleBuildDisabled } from "@/config/modules";

async function bootstrapRuntimeClient() {
  try {
    const status = await fetchBootstrapStatus();
    if (
      status.status === "ready"
      && status.active_connection.supabase_url
      && status.active_connection.anon_key
    ) {
      configureSupabaseClient({
        supabaseUrl: status.active_connection.supabase_url,
        supabasePublishableKey: status.active_connection.anon_key,
      });
    }
  } catch {
    // Fallback to env config when bootstrap API is not reachable.
  }
}

bootstrapRuntimeClient().finally(() => {
  if (!isModuleBuildDisabled("analytics_admin")) {
    initializeAnalytics();
  }
  createRoot(document.getElementById("root")!).render(<App />);
});
