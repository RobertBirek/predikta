import { supabase } from "@/integrations/supabase/client";
import { isModuleBuildDisabled } from "@/config/modules";
import { hasConsent, isTrackingConsentGranted, subscribeToCookieConsent } from "@/lib/cookieConsent";

export type PublicAnalyticsConfig = {
  enabled: boolean;
  gtm_container_id: string | null;
};

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
  }
}

const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,}$/i;
const GTM_SCRIPT_ID_PREFIX = "admincore-gtm-";

export function normalizeGtmContainerId(value: string | null | undefined) {
  return value?.trim().toUpperCase() ?? "";
}

export function isValidGtmContainerId(value: string | null | undefined) {
  return GTM_ID_PATTERN.test(normalizeGtmContainerId(value));
}

export async function fetchPublicAnalyticsConfig(): Promise<PublicAnalyticsConfig> {
  const { data, error } = await supabase.rpc("get_public_analytics_config");
  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    enabled: Boolean((row as PublicAnalyticsConfig | null)?.enabled),
    gtm_container_id: (row as PublicAnalyticsConfig | null)?.gtm_container_id ?? null,
  };
}

export function injectGoogleTagManager(containerId: string, doc: Document = document) {
  const normalized = normalizeGtmContainerId(containerId);
  if (!isValidGtmContainerId(normalized)) {
    return false;
  }

  const scriptId = `${GTM_SCRIPT_ID_PREFIX}${normalized}`;
  if (doc.getElementById(scriptId)) {
    return false;
  }

  const win = doc.defaultView ?? window;
  win.dataLayer = win.dataLayer ?? [];
  win.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });

  const script = doc.createElement("script");
  script.id = scriptId;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(normalized)}`;
  doc.head.appendChild(script);

  return true;
}

export async function initializeAnalytics() {
  if (
    isModuleBuildDisabled("analytics_admin") ||
    !isTrackingConsentGranted() ||
    location.pathname.startsWith("/newsletter/confirm")
  )
    return;

  try {
    const config = await fetchPublicAnalyticsConfig();
    if (!config.enabled || !isTrackingConsentGranted()) return;
    injectGoogleTagManager(config.gtm_container_id ?? "");
  } catch {
    // Analytics must never block application bootstrap.
  }
}

export function watchAnalyticsConsent(reload = () => window.location.reload()) {
  const sync = () => {
    if (!hasConsent("marketing") && document.getElementById("adsbygoogle-sdk")) {
      reload();
      return;
    }
    if (isTrackingConsentGranted()) {
      void initializeAnalytics();
    } else if (document.querySelector(`script[id^="${GTM_SCRIPT_ID_PREFIX}"]`)) {
      // Removing the script alone leaves third-party listeners running.
      reload();
    }
  };
  const unsubscribe = subscribeToCookieConsent(sync);
  sync();
  return unsubscribe;
}
