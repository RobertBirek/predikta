import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";

import { BrandingProvider, hexToHSL } from "@/contexts/BrandingContext";

const mockUseAuth = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockChannel = {
  on: vi.fn(() => mockChannel),
  subscribe: vi.fn(() => mockChannel),
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    channel: vi.fn(() => mockChannel),
    removeChannel: vi.fn(),
  },
}));

function setBrandingResponses(...responses: Array<Record<string, unknown>>) {
  const singleMock = vi.fn();
  responses.forEach((response) => {
    singleMock.mockResolvedValueOnce({ data: response, error: null });
  });
  if (responses.length === 1) {
    singleMock.mockResolvedValue({ data: responses[0], error: null });
  }

  // Łańcuch obsługuje oba query BrandingProvider:
  //  - branding_settings: .select().limit(1).single()
  //  - branding_themes:   .select().eq().limit(1).maybeSingle()
  const builder = {
    limit: () => builder,
    eq: () => builder,
    single: singleMock,
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
  mockFrom.mockReturnValue({
    select: () => builder,
  });
}

function renderBrandingProvider() {
  return render(
    createElement(BrandingProvider, null, createElement("div", { "data-testid": "branding-child" }, "child")),
  );
}

describe("Branding theme activation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({ session: null, loading: false });
    mockRpc.mockResolvedValue({ data: null, error: null });
    document.documentElement.removeAttribute("style");
    document.documentElement.classList.remove("dark");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute("style");
    document.documentElement.classList.remove("dark");
  });

  it("T-20: aplikuje CSS variables z branding_settings", async () => {
    setBrandingResponses({
      app_name: "Core Admin",
      primary_color: "#112233",
      background_color: "#fefefe",
      dark_primary_color: "#abcdef",
      dark_background_color: "#111111",
    });

    renderBrandingProvider();

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe(hexToHSL("#112233"));
      expect(document.documentElement.style.getPropertyValue("--background")).toBe(hexToHSL("#fefefe"));
    });
  });

  it("pobiera publiczną typografię przez minimalne RPC, nie przez tabelę motywów", async () => {
    setBrandingResponses({ app_name: "Predikta" });
    mockRpc.mockResolvedValue({
      data: { fontFamily: { sans: "Inter", heading: "Space Grotesk", mono: "JetBrains Mono" } },
      error: null,
    });

    renderBrandingProvider();

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("get_public_branding_theme_typography");
    });
    expect(mockFrom).not.toHaveBeenCalledWith("branding_themes");
  });

  it("T-20: ponowna aktywacja motywu aktualizuje CSS variables", async () => {
    setBrandingResponses(
      {
        app_name: "Core Admin A",
        primary_color: "#112233",
        dark_primary_color: "#abcdef",
      },
      {
        app_name: "Core Admin B",
        primary_color: "#334455",
        dark_primary_color: "#fedcba",
      },
    );

    const firstRender = renderBrandingProvider();
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe(hexToHSL("#112233"));
    });

    firstRender.unmount();
    renderBrandingProvider();

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe(hexToHSL("#334455"));
    });
  });

  it("T-20: w trybie dark stosuje dark mode variables", async () => {
    document.documentElement.classList.add("dark");
    setBrandingResponses({
      app_name: "Core Admin Dark",
      primary_color: "#0000ff",
      dark_primary_color: "#ff00ff",
      background_color: "#ffffff",
      dark_background_color: "#111111",
    });

    renderBrandingProvider();

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe(hexToHSL("#ff00ff"));
      expect(document.documentElement.style.getPropertyValue("--background")).toBe(hexToHSL("#111111"));
    });
  });

  it("T-20: nie otwiera subskrypcji realtime bez sesji", async () => {
    setBrandingResponses({ app_name: "Core Admin" });

    renderBrandingProvider();

    await waitFor(() => {
      expect(mockFrom).toHaveBeenCalled();
    });

    expect(mockChannel.subscribe).not.toHaveBeenCalled();
  });

  it("T-20: otwiera subskrypcji realtime po zalogowaniu", async () => {
    mockUseAuth.mockReturnValue({ session: { access_token: "token" }, loading: false });
    setBrandingResponses({ app_name: "Core Admin" });

    renderBrandingProvider();

    await waitFor(() => {
      expect(mockChannel.subscribe).toHaveBeenCalled();
    });
  });
});
