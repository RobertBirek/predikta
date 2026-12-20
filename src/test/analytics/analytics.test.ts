import { afterEach, describe, expect, it, vi } from "vitest";

import {
  initializeAnalytics,
  watchAnalyticsConsent,
  injectGoogleTagManager,
  isValidGtmContainerId,
  normalizeGtmContainerId,
} from "@/lib/analytics";
import { setCookieConsent } from "@/lib/cookieConsent";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

describe("Google Tag Manager analytics", () => {
  afterEach(() => {
    localStorage.clear();
    document.head.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("przy wyłączonym module analityki nadal reaguje na cofnięcie zgody na reklamy", async () => {
    vi.stubEnv("VITE_DISABLED_MODULES", "analytics_admin");
    vi.resetModules();
    const { watchAnalyticsConsent: watch } = await import("@/lib/analytics");
    const reload = vi.fn();
    rpc.mockResolvedValue({ data: { enabled: true, gtm_container_id: "GTM-ABC1234" } });
    setCookieConsent("accepted");
    const stop = watch(reload);
    try {
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.querySelector("script[src*='googletagmanager.com']")).toBeNull();
      const ads = document.createElement("script");
      ads.id = "adsbygoogle-sdk";
      document.head.appendChild(ads);
      setCookieConsent("v2:100");
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      stop();
    }
  });

  it("nie uruchamia GTM po cofnięciu zgody podczas pobierania ustawień", async () => {
    rpc.mockResolvedValue({ data: { enabled: true, gtm_container_id: "GTM-ABC1234" } });
    setCookieConsent("accepted");
    const loading = initializeAnalytics();
    setCookieConsent("rejected");
    await loading;
    expect(document.querySelector("script")).toBeNull();
  });

  it("po cofnięciu zgody w innej karcie zamyka dokument z uruchomionym GTM", async () => {
    const reload = vi.fn();
    rpc.mockResolvedValue({ data: { enabled: true, gtm_container_id: "GTM-ABC1234" } });
    const stop = watchAnalyticsConsent(reload);
    try {
      setCookieConsent("accepted");
      await vi.waitFor(() => expect(document.querySelector("script")).not.toBeNull());
      expect(reload).not.toHaveBeenCalled();
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      stop();
    }
  });

  it("normalizuje i waliduje GTM container ID", () => {
    expect(normalizeGtmContainerId(" gtm-abc1234 ")).toBe("GTM-ABC1234");
    expect(isValidGtmContainerId("GTM-ABC1234")).toBe(true);
    expect(isValidGtmContainerId("G-ABC1234")).toBe(false);
    expect(isValidGtmContainerId("GTM-")).toBe(false);
  });

  it("wstrzykuje skrypt GTM tylko raz dla tego samego kontenera", () => {
    const first = injectGoogleTagManager("GTM-ABC1234");
    const second = injectGoogleTagManager("gtm-abc1234");

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(document.querySelectorAll("script[src*='googletagmanager.com/gtm.js']")).toHaveLength(1);
    expect(window.dataLayer?.some((entry) => entry.event === "gtm.js")).toBe(true);
  });

  it("nie wstrzykuje skryptu dla nieprawidłowego ID", () => {
    expect(injectGoogleTagManager("G-INVALID")).toBe(false);
    expect(document.querySelector("script")).toBeNull();
  });
});
