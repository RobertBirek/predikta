import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import SetupGuard from "@/components/SetupGuard";

/**
 * Phase 3 smoke tests — pokrycie SetupGuard:
 * - loader podczas sprawdzania statusu
 * - redirect na /setup gdy aplikacja niezainicjalizowana
 * - redirect na /login gdy próbujemy wejść na /setup po inicjalizacji
 * - brak pętli redirectów gdy jesteśmy już na właściwej trasie
 */

const mockUseSetupCheck = vi.fn();
let currentPath = "/dashboard";

vi.mock("@/hooks/useSetupCheck", () => ({
  useSetupCheck: () => mockUseSetupCheck(),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useLocation: () => ({ pathname: currentPath }),
    Navigate: ({ to }: { to: string }) =>
      createElement("div", { "data-testid": "redirect", "data-to": to }, `redirect:${to}`),
  };
});

function renderGuard() {
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(
        SetupGuard,
        { children: createElement("div", { "data-testid": "guarded-content" }, "OK") } as never,
      ),
    ),
  );
}

describe("Phase 3 smoke: SetupGuard", () => {
  beforeEach(() => {
    currentPath = "/dashboard";
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("P3-SG-01: pokazuje loader gdy status=loading", () => {
    mockUseSetupCheck.mockReturnValue("loading");
    const { container } = renderGuard();
    expect(container.querySelector(".animate-spin")).toBeTruthy();
    expect(screen.queryByTestId("guarded-content")).toBeNull();
    expect(screen.queryByTestId("redirect")).toBeNull();
  });

  it("P3-SG-02: redirect na /setup gdy not_initialized i jesteśmy poza /setup", async () => {
    currentPath = "/dashboard";
    mockUseSetupCheck.mockReturnValue("not_initialized");
    renderGuard();
    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/setup");
    });
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("P3-SG-03: brak pętli redirectów gdy not_initialized i jesteśmy już na /setup", async () => {
    currentPath = "/setup";
    mockUseSetupCheck.mockReturnValue("not_initialized");
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("redirect")).toBeNull();
  });

  it("P3-SG-04: redirect na /login gdy initialized i próbujemy wejść na /setup", async () => {
    currentPath = "/setup";
    mockUseSetupCheck.mockReturnValue("initialized");
    renderGuard();
    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/login");
    });
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("P3-SG-05: renderuje content gdy initialized i jesteśmy poza /setup", async () => {
    currentPath = "/dashboard";
    mockUseSetupCheck.mockReturnValue("initialized");
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("redirect")).toBeNull();
  });

  it("P3-SG-06: status=error blokuje content i nie uruchamia setupu", async () => {
    currentPath = "/dashboard";
    mockUseSetupCheck.mockReturnValue("error");
    renderGuard();
    await waitFor(() => {
      expect(screen.getByText("Nie można sprawdzić statusu konfiguracji")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("guarded-content")).toBeNull();
    expect(screen.queryByTestId("redirect")).toBeNull();
  });
});
