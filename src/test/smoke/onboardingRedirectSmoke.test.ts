import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import ProtectedRoute from "@/components/ProtectedRoute";

/**
 * Phase 3 smoke tests — onboarding redirect flow (Epic 12).
 * Pokrywa kombinacje status × onboarding × ścieżka × rola.
 */

const mockUseAuth = vi.fn();
const mockUseUserRole = vi.fn();
const mockUseProfile = vi.fn();
const mockUseMaintenanceMode = vi.fn();
const mockUsePermissions = vi.fn();

const mockFrom = vi.fn();
const mockMfaListFactors = vi.fn();
const mockGetAuthenticatorAssuranceLevel = vi.fn();
const mockGetRequiredLegalAcceptanceState = vi.fn();

let currentPath = "/dashboard";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock("@/hooks/useProfile", () => ({
  useProfile: () => mockUseProfile(),
}));

vi.mock("@/hooks/useMaintenanceMode", () => ({
  useMaintenanceMode: () => mockUseMaintenanceMode(),
}));

vi.mock("@/hooks/useSystemModules", () => ({
  useSystemModules: () => ({ modules: [], moduleState: {}, buildDisabledKeys: new Set(), loading: false, refetch: vi.fn() }),
}));

vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => mockUsePermissions(),
}));

vi.mock("@/pages/MaintenancePage", () => ({
  default: () => createElement("div", { "data-testid": "maintenance-page" }, "maintenance"),
}));

vi.mock("@/lib/legalDocumentsApi", () => ({
  getRequiredLegalAcceptanceState: (...args: unknown[]) => mockGetRequiredLegalAcceptanceState(...args),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    auth: {
      mfa: {
        listFactors: (...args: unknown[]) => mockMfaListFactors(...args),
        getAuthenticatorAssuranceLevel: (...args: unknown[]) => mockGetAuthenticatorAssuranceLevel(...args),
      },
    },
  },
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

function setupCommonMocks() {
  mockFrom.mockReturnValue({
    select: () => ({
      in: vi.fn().mockResolvedValue({ data: [], error: null }),
    }),
  });
  mockMfaListFactors.mockResolvedValue({ data: { totp: [] }, error: null });
  mockGetAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null });
  mockUseAuth.mockReturnValue({
    user: { id: "user-1" },
    loading: false,
    signOut: vi.fn(),
  });
  mockUseUserRole.mockReturnValue({ roles: ["user"], isAdmin: false, isSuperAdmin: false, loading: false });
  mockUsePermissions.mockReturnValue({ permissions: [], rolePermissions: [], loading: false });
  mockUseMaintenanceMode.mockReturnValue({
    maintenance: { enabled: false, message: "" },
    loading: false,
  });
  mockGetRequiredLegalAcceptanceState.mockResolvedValue({
    requiredDocuments: [],
    missingDocuments: [],
  });
}

function renderGuard(requireAdmin = false) {
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(
        ProtectedRoute,
        { requireAdmin, children: createElement("div", { "data-testid": "guarded-content" }, "OK") } as never,
      ),
    ),
  );
}

describe("Phase 3 smoke: onboarding redirect", () => {
  beforeEach(() => {
    currentPath = "/dashboard";
    vi.clearAllMocks();
    setupCommonMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("P3-OB-01: nowy user na /dashboard z onboarding_completed=false → /onboarding", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: false },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("redirect").getAttribute("data-to")).toBe("/onboarding");
    });
  });

  it("P3-OB-02: nowy user na /admin/users (admin) z onboarding_completed=false → /onboarding", async () => {
    currentPath = "/admin/users";
    mockUseUserRole.mockReturnValue({ isAdmin: true, loading: false });
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: false },
      loading: false,
    });
    renderGuard(true);
    await waitFor(() => {
      expect(screen.getByTestId("redirect").getAttribute("data-to")).toBe("/onboarding");
    });
  });

  it("P3-OB-03: user już na /onboarding nie jest redirectowany (no-loop)", async () => {
    currentPath = "/onboarding";
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: false },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("redirect")).toBeNull();
  });

  it("P3-OB-04: user z ukończonym onboardingiem na /dashboard → kontent", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: true },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("P3-OB-05: brak profilu (jeszcze nie załadowany rekord) → kontent (fallback bezpieczny)", async () => {
    mockUseProfile.mockReturnValue({ profile: null, loading: false });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("P3-OB-06: profileLoading=true pokazuje loader, nie redirectuje przedwcześnie", async () => {
    mockUseProfile.mockReturnValue({ profile: null, loading: true });
    const { container } = renderGuard();
    await waitFor(() => {
      expect(container.querySelector(".animate-spin")).toBeTruthy();
    });
    expect(screen.queryByTestId("redirect")).toBeNull();
  });
});
