import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import CookieConsent from "@/components/CookieConsent";
import {
  COOKIE_CONSENT_STORAGE_KEY,
  getCookieConsent,
  isTrackingConsentGranted,
  setCookieConsent,
} from "@/lib/cookieConsent";

const mockFetchCookieSettings = vi.fn();

vi.mock("@/features/cookies/api", () => ({
  fetchCookieSettings: (...args: unknown[]) => mockFetchCookieSettings(...args),
}));

describe("cookie consent", () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetchCookieSettings.mockResolvedValue({
      enabled: true,
      title: "Cookies",
      description: "Opis",
      policy_link: "/privacy-policy",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("jest fail-closed bez zapisanej zgody", () => {
    expect(getCookieConsent()).toBe("undecided");
    expect(isTrackingConsentGranted()).toBe(false);
  });

  it("zapisuje odmowę i nie traktuje jej jako zgody trackingowej", () => {
    setCookieConsent("rejected");

    expect(localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY)).toBe("rejected");
    expect(getCookieConsent()).toBe("rejected");
    expect(isTrackingConsentGranted()).toBe(false);
  });

  it("pokazuje równorzędne akcje akceptacji i odmowy", async () => {
    render(<CookieConsent />);

    const accept = await screen.findByRole("button", { name: "Akceptuję" });
    const reject = screen.getByRole("button", { name: "Odrzucam" });
    expect(accept).toHaveClass(reject.className);

    fireEvent.click(reject);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Odrzucam" })).not.toBeInTheDocument();
    });
    expect(getCookieConsent()).toBe("rejected");
  });
});
