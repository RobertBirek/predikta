import { afterEach, describe, expect, it, vi } from "vitest";

import {
  injectGoogleTagManager,
  isValidGtmContainerId,
  normalizeGtmContainerId,
} from "@/lib/analytics";

describe("Google Tag Manager analytics", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    vi.restoreAllMocks();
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
