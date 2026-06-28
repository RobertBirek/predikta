import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";

const mockUseBrandingLogo = vi.hoisted(() => vi.fn());
const mockUseUserRole = vi.hoisted(() => vi.fn());
const mockUseSystemModules = vi.hoisted(() => vi.fn());
const mockUsePermissions = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useBrandingLogo", () => ({
  useBrandingLogo: () => mockUseBrandingLogo(),
}));

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock("@/hooks/useSystemModules", () => ({
  useSystemModules: () => mockUseSystemModules(),
}));

vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => mockUsePermissions(),
}));

vi.mock("@/hooks/useMobileNavClose", () => ({
  useMobileNavClose: vi.fn(),
}));

import AdminSidebar from "@/components/admin/AdminSidebar";

describe("AdminSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = "sidebar:state=true; path=/";
    localStorage.clear();

    mockUseBrandingLogo.mockReturnValue({
      squareLogo: null,
      appName: "Predikta",
    });

    mockUseUserRole.mockReturnValue({
      roles: ["super_admin"],
      isAdmin: true,
      isSuperAdmin: true,
    });

    mockUseSystemModules.mockReturnValue({
      moduleState: {},
    });

    mockUsePermissions.mockReturnValue({
      permissions: [],
      rolePermissions: [],
      loading: false,
    });
  });

  it("shows the draws area and its admin routes", () => {
    render(
      <MemoryRouter initialEntries={["/admin"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SidebarProvider>
          <AdminSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTitle("Losowania Lotto")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Losowania Lotto"));

    expect(screen.getByText("Losowania Lotto")).toBeInTheDocument();
    expect(screen.getByText("Panel")).toBeInTheDocument();
    expect(screen.getByText("Import")).toBeInTheDocument();
    expect(screen.getByText("Synchronizacja")).toBeInTheDocument();
    expect(screen.getByText("Statystyki")).toBeInTheDocument();
    expect(screen.getByText("Ustawienia")).toBeInTheDocument();
  });
});
