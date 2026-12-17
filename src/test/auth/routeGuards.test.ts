import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import ProtectedRoute from "@/components/ProtectedRoute";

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
  useSystemModules: () => ({
    modules: [],
    moduleState: {},
    buildDisabledKeys: new Set(),
    loading: false,
    refetch: vi.fn(),
  }),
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
  mockGetAuthenticatorAssuranceLevel.mockResolvedValue({
    data: { currentLevel: "aal1", nextLevel: "aal1" },
    error: null,
  });
}

function setDefaultHookMocks() {
  mockUseAuth.mockReturnValue({
    user: { id: "user-1" },
    loading: false,
    signOut: vi.fn(),
  });
  mockUseUserRole.mockReturnValue({ roles: ["user"], isAdmin: false, isSuperAdmin: false, loading: false });
  mockUsePermissions.mockReturnValue({ permissions: [], rolePermissions: [], loading: false });
  mockUseProfile.mockReturnValue({ profile: null, loading: false });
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
      {},
      createElement(
        ProtectedRoute,
        { requireAdmin, children: createElement("div", { "data-testid": "guarded-content" }, "Chronione") } as never,
        createElement("div", { "data-testid": "guarded-content" }, "Chronione"),
      ),
    ),
  );
}

describe("Route guards", () => {
  beforeEach(() => {
    currentPath = "/dashboard";
    vi.clearAllMocks();
    setupMfaMocks();
    setDefaultHookMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blokuje dostęp po błędzie odczytu wymagań MFA", async () => {
    mockFrom.mockReturnValue({ select: () => ({ in: async () => ({ data: null, error: { message: "offline" } }) }) });
    renderGuard();
    expect(await screen.findByRole("alert")).toHaveTextContent("ustawień uwierzytelniania");
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("T-10: redirect na /login gdy użytkownik jest niezalogowany", async () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      signOut: vi.fn(),
    });

    renderGuard();

    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/login");
    });
  });

  it("T-10: renderuje children gdy sesja istnieje", async () => {
    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("T-10: requireAdmin przekierowuje na /dashboard dla użytkownika bez roli admin", async () => {
    mockUseUserRole.mockReturnValue({ isAdmin: false, loading: false });

    renderGuard(true);

    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/dashboard");
    });
  });

  it("T-10: requireAdmin przepuszcza użytkownika z rolą admin", async () => {
    mockUseUserRole.mockReturnValue({ isAdmin: true, loading: false });

    renderGuard(true);

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("T-11: przekierowuje na /onboarding gdy onboarding_completed=false", async () => {
    currentPath = "/profile";
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: false },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/onboarding");
    });
  });

  it("T-11: nie przekierowuje na onboarding gdy onboarding_completed=true", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: true },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("T-12: przekierowuje na /legal/accept gdy brakuje wymaganej akceptacji", async () => {
    mockUseProfile.mockReturnValue({
      profile: { account_status: "active", onboarding_completed: true },
      loading: false,
    });
    mockGetRequiredLegalAcceptanceState.mockResolvedValue({
      requiredDocuments: [{ id: "doc-1", document_key: "terms", version: "2.0.0" }],
      missingDocuments: [{ id: "doc-1", document_key: "terms", version: "2.0.0" }],
    });

    renderGuard();

    await waitFor(() => {
      const redirect = screen.getByTestId("redirect");
      expect(redirect.getAttribute("data-to")).toBe("/legal/accept");
    });
  });
});
