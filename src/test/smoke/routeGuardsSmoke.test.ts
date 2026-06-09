import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import ProtectedRoute from "@/components/ProtectedRoute";

/**
 * Phase 3 smoke tests — uzupełniają T-10/T-11 z routeGuards.test.ts
 * o maintenance mode, statusy konta i krytyczne edge case'y guardów.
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

function setupMfaMocks(settings: Array<{ key: string; value: boolean | string }> = []) {
  mockFrom.mockReturnValue({
    select: () => ({
      in: vi.fn().mockResolvedValue({ data: settings, error: null }),
    }),
  });

  mockMfaListFactors.mockResolvedValue({
    data: { totp: [] },
    error: null,
  });
  mockGetAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null });
}

function setDefaultHookMocks() {
  mockUseAuth.mockReturnValue({
    user: { id: "user-1" },
    loading: false,
    signOut: vi.fn(),
  });
  mockUseUserRole.mockReturnValue({ roles: ["user"], isAdmin: false, isSuperAdmin: false, loading: false });
  mockUsePermissions.mockReturnValue({ permissions: [], rolePermissions: [], loading: false });
  mockUseProfile.mockReturnValue({
    profile: { account_status: "active", onboarding_completed: true },
    loading: false,
  });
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

describe("Phase 3 smoke: route guards", () => {
  beforeEach(() => {
    currentPath = "/dashboard";
    vi.clearAllMocks();
    setupMfaMocks();
    setDefaultHookMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("P3-RG-01: pokazuje loader gdy authLoading=true (public guard)", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true, signOut: vi.fn() });
    const { container } = renderGuard();
    expect(container.querySelector(".animate-spin")).toBeTruthy();
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("P3-RG-02: maintenance mode blokuje zwykłego użytkownika", async () => {
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("maintenance-page")).toBeInTheDocument();
    });
  });

  it("P3-RG-03: maintenance mode NIE blokuje admina (safety rule)", async () => {
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });
    mockUseUserRole.mockReturnValue({ isAdmin: true, loading: false });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("maintenance-page")).toBeNull();
  });

  it("P3-RG-04: konto suspended pokazuje ekran ograniczenia zamiast contentu", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "suspended", onboarding_completed: true },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByText(/Konto jest ograniczone/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("P3-RG-05: konto inactive pokazuje ekran ograniczenia", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "inactive", onboarding_completed: true },
      loading: false,
    });
    renderGuard();
    await waitFor(() => {
      expect(screen.getByText(/Konto jest ograniczone/i)).toBeInTheDocument();
    });
  });

  it("P3-RG-06: admin guard działa razem z onboarding redirect (onboarding wins)", async () => {
    currentPath = "/admin/users";
    mockUseUserRole.mockReturnValue({ isAdmin: true, loading: false });
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: false },
      loading: false,
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/onboarding");
    });
  });

  it("P3-RG-07: na stronie /onboarding nie ma pętli redirectów gdy onboarding_completed=false", async () => {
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

  it("P3-RG-08: MFA wymuszone dla wszystkich + brak factor → redirect na /profile", async () => {
    setupMfaMocks([{ key: "mfa_enforced_for_all", value: true }]);
    renderGuard();
    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/profile");
    });
  });

  it("P3-RG-09: MFA wymuszone tylko dla admin, user nie-admin przechodzi", async () => {
    setupMfaMocks([{ key: "mfa_enforced_for_admins", value: true }]);
    renderGuard();
    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });
});
