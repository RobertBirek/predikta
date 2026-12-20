import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import AdBanner from "@/components/AdBanner";
import AdSection from "@/features/landing/sections/AdSection";
import { setCookieConsent } from "@/lib/cookieConsent";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
beforeEach(() => {
  localStorage.clear();
  from.mockReset().mockImplementation((name: string) => {
    const data =
      name === "ad_settings"
        ? { is_enabled: true }
        : { is_enabled: true, mode: "custom", custom_html: '<b id="custom">tekst</b>' };
    const query = { select: () => query, eq: () => query, limit: () => query, maybeSingle: async () => ({ data }) };
    return query;
  });
});
it.each(["undecided", "rejected"] as const)("nie pobiera konfiguracji ani reklamy przy decyzji %s", async (choice) => {
  setCookieConsent(choice);
  await act(async () => {
    render(
      <>
        <AdBanner />
        <AdSection content={{}} />
      </>,
    );
  });
  expect(from).not.toHaveBeenCalled();
  expect(document.querySelector("iframe, #custom")).toBeNull();
});
it("izoluje kod na stronie publicznej i usuwa reklamę po wycofaniu", async () => {
  setCookieConsent("accepted");
  render(<AdSection content={{}} />);
  expect(await screen.findByTitle(/Reklama/)).toHaveAttribute("sandbox", "");
  expect(document.querySelector("#custom")).toBeNull();
  act(() => setCookieConsent("rejected"));
  expect(document.querySelector("iframe")).toBeNull();
});
