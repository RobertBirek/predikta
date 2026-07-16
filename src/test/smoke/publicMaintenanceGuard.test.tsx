import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import PublicMaintenanceGuard from "@/components/PublicMaintenanceGuard";

const mockUseAuth = vi.fn();
const mockUseUserRole = vi.fn();
const mockUseMaintenanceMode = vi.fn();

let currentPath = "/";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock("@/hooks/useMaintenanceMode", () => ({
  useMaintenanceMode: () => mockUseMaintenanceMode(),
}));

vi.mock("@/pages/MaintenancePage", () => ({
  default: () => createElement("div", { "data-testid": "maintenance-page" }, "maintenance"),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useLocation: () => ({ pathname: currentPath }),
  };
});

function setDefaultMocks() {
  mockUseAuth.mockReturnValue({ user: null, loading: false });
  mockUseUserRole.mockReturnValue({ isAdmin: false, loading: false });
  mockUseMaintenanceMode.mockReturnValue({
    maintenance: { enabled: false, message: "" },
    loading: false,
  });
}

function renderGuard() {
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(PublicMaintenanceGuard, {
        children: createElement("div", { "data-testid": "guarded-content" }, "OK"),
      } as never),
    ),
  );
}

describe("PublicMaintenanceGuard", () => {
  beforeEach(() => {
    currentPath = "/";
    vi.clearAllMocks();
    setDefaultMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blokuje gościa na publicznej trasie podczas maintenance", async () => {
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("maintenance-page")).toBeInTheDocument();
    });
  });

  it("przepuszcza gościa na /login podczas maintenance", async () => {
    currentPath = "/login";
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("przepuszcza gościa na /setup podczas maintenance", async () => {
    currentPath = "/setup";
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });

  it("przepuszcza admina mimo maintenance", async () => {
    mockUseUserRole.mockReturnValue({ isAdmin: true, loading: false });
    mockUseMaintenanceMode.mockReturnValue({
      maintenance: { enabled: true, message: "Przerwa techniczna" },
      loading: false,
    });

    renderGuard();

    await waitFor(() => {
      expect(screen.getByTestId("guarded-content")).toBeInTheDocument();
    });
  });
});
