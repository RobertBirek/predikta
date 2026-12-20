import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import CookieConsent from "@/components/CookieConsent";
import SiteLinks from "@/components/SiteLinks";
import { CookiesInfo } from "@/pages/PrivacyInfo";
import { MemoryRouter } from "react-router-dom";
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
    vi.unstubAllEnvs();
  });

  it("wyświetla tylko jawną identyfikację administratora i wykaz pamięci przeglądarki", () => {
    vi.stubEnv("VITE_PUBLIC_ADMINISTRATOR", "Przykład, kontakt@example.invalid");
    vi.stubEnv("VITE_PUBLIC_COOKIE_DETAILS", "test_tag: pomiar, 1 dzień");
    render(
      <MemoryRouter>
        <SiteLinks />
        <CookiesInfo />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Przykład, kontakt@example.invalid/)).toBeVisible();
    expect(screen.getByText(/sidebar:state/)).toBeVisible();
    expect(screen.getByText(/predikta.age_gate.draws/)).toBeVisible();
    expect(screen.getByText(/test_tag: pomiar, 1 dzień/)).toBeVisible();
  });

  it("jest fail-closed bez zapisanej zgody", () => {
    localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, "accepted");
    expect(getCookieConsent()).toBe("undecided");
    expect(isTrackingConsentGranted()).toBe(false);
  });

  it("odrębnie zapisuje zgodę na analitykę i marketing", async () => {
    render(<CookieConsent />);
    fireEvent.click(await screen.findByLabelText("Analityka"));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wybór" }));
    expect(isTrackingConsentGranted()).toBe(true);
    expect(getCookieConsent()).not.toBe("accepted");
  });

  it("zapisuje odmowę i nie traktuje jej jako zgody trackingowej", () => {
    setCookieConsent("rejected");

    expect(localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY)).toBe("rejected");
    expect(getCookieConsent()).toBe("rejected");
    expect(isTrackingConsentGranted()).toBe(false);
  });

  it("otwiera kopię wyborów i wycofuje wyłącznie marketing po zatwierdzeniu", async () => {
    setCookieConsent("accepted");
    sessionStorage.setItem("session_id", "original");
    render(
      <MemoryRouter>
        <SiteLinks />
        <CookieConsent />
      </MemoryRouter>,
    );
    const open = screen.getByRole("button", { name: "Ustawienia cookies" });
    fireEvent.click(open);
    const marketing = await screen.findByLabelText("Marketing i reklamy");
    expect(getCookieConsent()).toBe("accepted");
    expect(marketing).toBeChecked();
    fireEvent.click(marketing);
    fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(getCookieConsent()).toBe("accepted");
    fireEvent.click(open);
    fireEvent.click(await screen.findByLabelText("Marketing i reklamy"));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wybór" }));
    expect(getCookieConsent()).toBe("v2:101");
    expect(sessionStorage.getItem("session_id")).toBe("original");
    expect(screen.queryByRole("region", { name: "Ustawienia cookies" })).not.toBeInTheDocument();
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
