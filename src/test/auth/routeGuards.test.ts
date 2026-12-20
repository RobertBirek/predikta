import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import ProtectedRoute from "@/components/ProtectedRoute";
import MfaSetupCard from "@/components/MfaSetupCard";

const mockUseAuth = vi.fn();
const mockUseUserRole = vi.fn();
const mockUseProfile = vi.fn();
const mockUseMaintenanceMode = vi.fn();
const mockUsePermissions = vi.fn();

const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockVerify = vi.fn();
const mockChallenge = vi.fn();
const mockEnroll = vi.fn();
const mockMfaListFactors = vi.fn();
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
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: {
      mfa: {
        enroll: (...args: unknown[]) => mockEnroll(...args),
        challenge: (...args: unknown[]) => mockChallenge(...args),
        verify: (...args: unknown[]) => mockVerify(...args),
        listFactors: (...args: unknown[]) => mockMfaListFactors(...args),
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

const policy = { enabled: true, required: false, verified: false, age_required: false };
function setupMfaMocks(changes = {}) {
  mockRpc.mockResolvedValue({ data: { ...policy, ...changes }, error: null });
  mockChallenge.mockResolvedValue({ data: { id: "challenge" }, error: null });
  mockMfaListFactors.mockResolvedValue({
    data: { totp: [] },
    error: null,
  });
}

function setDefaultHookMocks() {
  mockUseAuth.mockReturnValue({
    user: { id: "user-1" },
    session: { access_token: "test-session" },
    loading: false,
    signOut: vi.fn(),
  });
  mockUseUserRole.mockReturnValue({ roles: ["user"], isAdmin: false, isSuperAdmin: false, loading: false });
  mockUsePermissions.mockReturnValue({ permissions: [], rolePermissions: [], loading: false });
  mockUseProfile.mockReturnValue({ profile: { account_status: "active", onboarding_completed: true }, loading: false });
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
    mockRpc.mockResolvedValue({ data: null, error: { message: "offline" } });
    renderGuard();
    expect(await screen.findByRole("alert")).toHaveTextContent("ustawień uwierzytelniania");
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it.each([
    [null],
    [[]],
    [{ enabled: true }],
    [{ ...policy, verified: null }],
    [{ ...policy, enabled: false, required: true }],
  ])("odmawia bez pełnej polityki sesji: %j", async (data) => {
    mockRpc.mockResolvedValue({ data, error: null });
    renderGuard();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("samodzielna karta odmawia przy niepełnej polityce i błędzie listy czynników", async () => {
    mockRpc.mockResolvedValueOnce({ data: {}, error: null });
    mockMfaListFactors.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    render(createElement(MfaSetupCard));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(mockMfaListFactors).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Spróbuj ponownie"));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(mockMfaListFactors).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /Włącz 2FA/ })).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("nie używa niepełnego wyzwania ani nie odblokowuje sesji po błędzie weryfikacji TOTP", async () => {
    setupMfaMocks({ required: true });
    mockMfaListFactors.mockResolvedValue({ data: { totp: [{ status: "verified", id: "t" }] }, error: null });
    mockChallenge.mockResolvedValueOnce({ data: {}, error: null });
    mockVerify.mockResolvedValue({ data: null, error: { message: "provider diagnostic" } });
    renderGuard();
    const code = await screen.findByLabelText("Kod TOTP");
    const submit = screen.getByRole("button", { name: "Zweryfikuj" });
    fireEvent.change(code, { target: { value: "111111" } });
    fireEvent.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("weryfikacji");
    expect(mockVerify).not.toHaveBeenCalled();
    fireEvent.change(code, { target: { value: "222222" } });
    fireEvent.click(submit);
    await waitFor(() => expect(mockVerify).toHaveBeenCalledOnce());
    expect(await screen.findByRole("alert")).toHaveTextContent("kod");
    expect(screen.queryByTestId("guarded-content")).toBeNull();
    expect(screen.queryByText("provider diagnostic")).toBeNull();
    expect(mockRpc).toHaveBeenCalledOnce();
  });

  it("umożliwia ponowienie TOTP, gdy po weryfikacji serwer nadal widzi AAL1", async () => {
    setupMfaMocks({ required: true });
    mockMfaListFactors.mockResolvedValue({ data: { totp: [{ status: "verified", id: "t" }] }, error: null });
    mockVerify.mockResolvedValue({ data: {}, error: null });
    renderGuard();
    fireEvent.change(await screen.findByLabelText("Kod TOTP"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Zweryfikuj" }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText("Kod TOTP")).toHaveValue("");
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("odmawia przy braku profilu", async () => {
    mockUseProfile.mockReturnValue({ profile: null, loading: false });
    renderGuard();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByTestId("guarded-content")).toBeNull();
  });

  it("odświeża wymagania na powrocie do okna i sprawdza sesję po kodzie TOTP", async () => {
    renderGuard();
    expect(await screen.findByTestId("guarded-content")).toBeVisible();
    mockRpc.mockResolvedValue({ data: { ...policy, required: true }, error: null });
    mockMfaListFactors.mockResolvedValue({ data: { totp: [{ status: "verified", id: "t" }] }, error: null });
    mockVerify.mockResolvedValue({ data: {}, error: null });
    fireEvent.focus(window);
    const code = await screen.findByLabelText("Kod TOTP");
    expect(screen.queryByTestId("guarded-content")).toBeNull();
    expect(screen.queryByRole("button", { name: /Wyłącz 2FA/ })).toBeNull();
    fireEvent.change(code, { target: { value: "123456" } });
    mockRpc.mockResolvedValue({ data: { ...policy, required: true, verified: true }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Zweryfikuj" }));
    expect(await screen.findByTestId("guarded-content")).toBeVisible();
    expect(mockVerify).toHaveBeenCalledWith({ factorId: "t", challengeId: "challenge", code: "123456" });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("wymaga ponownego odczytu po zmianie tokenu tej samej osoby", async () => {
    const { rerender } = renderGuard();
    expect(await screen.findByTestId("guarded-content")).toBeVisible();
    const previous = mockUseAuth();
    mockUseAuth.mockReturnValue({ ...previous, session: { access_token: "other-token" } });
    setupMfaMocks({ required: true });
    rerender(createElement(MemoryRouter, {}, createElement(ProtectedRoute, { children: "Chronione" })));
    expect(screen.queryByText("Chronione")).toBeNull();
    expect(await screen.findByRole("button", { name: /Włącz 2FA/ })).toBeVisible();
  });

  it("OAuth: wymaga daty i oświadczenia; dostęp dopiero po potwierdzeniu przez serwer", async () => {
    setupMfaMocks({ age_required: true });
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetch);
    try {
      renderGuard();
      const date = await screen.findByLabelText("Data urodzenia");
      const submit = screen.getByRole("button", { name: "Potwierdź" });
      fireEvent.change(date, { target: { value: "2000-02-29" } });
      expect(submit).toBeDisabled();
      fireEvent.click(screen.getByLabelText("Oświadczam, że mam ukończone 18 lat"));
      fireEvent.change(date, { target: { value: "2020-01-02" } });
      fireEvent.click(submit);
      expect(fetch).not.toHaveBeenCalled();
      expect(screen.queryByTestId("guarded-content")).toBeNull();
      fireEvent.change(date, { target: { value: "2000-02-29" } });
      setupMfaMocks();
      fireEvent.click(submit);
      expect(await screen.findByTestId("guarded-content")).toBeVisible();
      expect(fetch).toHaveBeenCalledWith(
        "/api/auth/confirm-age",
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: "Bearer test-session" }),
          body: JSON.stringify({ birthDate: "2000-02-29", ageConfirmed: true }),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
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

  it.each(["/profile", "/admin/profile"])(
    "pozwala skonfigurować wymagane MFA przed onboardingiem: %s",
    async (path) => {
      currentPath = path;
      mockUseUserRole.mockReturnValue({ roles: ["super_admin"], isSuperAdmin: true, isAdmin: true, loading: false });
      setupMfaMocks({ required: true });
      mockUseMaintenanceMode.mockReturnValue({ maintenance: { enabled: true }, loading: false });
      mockEnroll.mockResolvedValue({ data: { id: "new", totp: { qr_code: "", secret: "test-only" } }, error: null });
      mockVerify.mockResolvedValue({ data: {}, error: null });
      mockUseProfile.mockReturnValue({
        profile: { account_status: "active", onboarding_completed: false },
        loading: false,
      });
      renderGuard(path.startsWith("/admin"));
      fireEvent.click(await screen.findByRole("button", { name: /Włącz 2FA/ }));
      fireEvent.change(await screen.findByLabelText("Kod weryfikacyjny"), { target: { value: "123456" } });
      expect(screen.queryByTestId("guarded-content")).toBeNull();
      mockRpc.mockResolvedValue({ data: { ...policy, required: true, verified: true }, error: null });
      fireEvent.click(screen.getByRole("button", { name: "Weryfikuj" }));
      expect(await screen.findByTestId("redirect")).toHaveAttribute("data-to", "/onboarding");
    },
  );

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
