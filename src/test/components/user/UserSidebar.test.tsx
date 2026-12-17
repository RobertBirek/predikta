import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

const mockUseBrandingLogo = vi.hoisted(() => vi.fn());
const mockUseUserRole = vi.hoisted(() => vi.fn());
const mockUseSystemModules = vi.hoisted(() => vi.fn());
const mockUsePermissions = vi.hoisted(() => vi.fn());
const mockUseIsMobile = vi.hoisted(() => vi.fn());

const memoryRouterProps = {};

vi.mock("@/hooks/useBrandingLogo", () => ({
  useBrandingLogo: () => mockUseBrandingLogo(),
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => mockUseIsMobile(),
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

import UserSidebar from "@/components/user/UserSidebar";

function ExternalNavigationHarness() {
  const navigate = useNavigate();

  return (
    <button type="button" onClick={() => navigate("/settings")}>
      Idź do ustawień
    </button>
  );
}

describe("UserSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = "sidebar:state=true; path=/";
    localStorage.clear();

    mockUseIsMobile.mockReturnValue(false);

    mockUseBrandingLogo.mockReturnValue({
      squareLogo: null,
      appName: "AdminCore",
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

  it("shows all user areas including domain modules and does not render admin link in the sidebar", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]} {...memoryRouterProps}>
        <SidebarProvider>
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    expect(screen.getAllByTitle("Przegląd")).toHaveLength(2);
    expect(screen.getByTitle("Losowania Lotto")).toBeInTheDocument();
    expect(screen.getByTitle("Konto użytkownika")).toBeInTheDocument();
    expect(screen.getByTitle("Ustawienia użytkownika")).toBeInTheDocument();
    expect(screen.queryByText("Strefa Admina")).not.toBeInTheDocument();
    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.getByText("Na bieżąco")).toBeInTheDocument();
    expect(screen.getByText("Panel")).toBeInTheDocument();
    expect(screen.getByText("Powiadomienia")).toBeInTheDocument();
    expect(screen.getByText("Logi aktywności")).toBeInTheDocument();
    expect(screen.getByText("Moduły Predikty")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Losowania Lotto"));

    expect(screen.getByText("Gry")).toBeInTheDocument();
    expect(screen.getByText("Moje kupony")).toBeInTheDocument();
    expect(screen.getByText("Wygrane")).toBeInTheDocument();
  });

  it("switches visible routes when changing the active user area", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]} {...memoryRouterProps}>
        <SidebarProvider>
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTitle("Konto użytkownika"));

    expect(screen.getByText("Profil i dane")).toBeInTheDocument();
    expect(screen.getByText("Plan i rozliczenia")).toBeInTheDocument();
    expect(screen.getByText("Kontakt i opinie")).toBeInTheDocument();
    expect(screen.getByText("Profil")).toBeInTheDocument();
    expect(screen.getByText("Płatności")).toBeInTheDocument();
    expect(screen.getByText("Pomoc")).toBeInTheDocument();
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });

  it("updates the visible area when navigation happens outside the sidebar", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]} {...memoryRouterProps}>
        <SidebarProvider>
          <ExternalNavigationHarness />
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Idź do ustawień" }));

    expect(screen.getByText("Ustawienia użytkownika")).toBeInTheDocument();
    expect(screen.getByText("Personalizacja")).toBeInTheDocument();
    expect(screen.getByText("O systemie")).toBeInTheDocument();
    expect(screen.getByText("Ustawienia")).toBeInTheDocument();
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });

  it("opens a full mobile menu even when desktop sidebar state was collapsed", () => {
    mockUseIsMobile.mockReturnValue(true);
    document.cookie = "sidebar:state=false; path=/";

    render(
      <MemoryRouter initialEntries={["/dashboard"]} {...memoryRouterProps}>
        <SidebarProvider>
          <SidebarTrigger />
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

    expect(screen.getByText("Przegląd")).toBeInTheDocument();
    expect(screen.getByText("Panel")).toBeInTheDocument();
    expect(screen.getByText("Powiadomienia")).toBeInTheDocument();
  });

  it("shows a flyout with area links when the desktop sidebar is collapsed", () => {
    document.cookie = "sidebar:state=false; path=/";

    render(
      <MemoryRouter initialEntries={["/dashboard"]} {...memoryRouterProps}>
        <SidebarProvider>
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTitle("Konto użytkownika"));

    expect(screen.getByText("Profil i dane")).toBeInTheDocument();
    expect(screen.getByText("Profil")).toBeInTheDocument();
    expect(screen.getByText("Plan i rozliczenia")).toBeInTheDocument();
  });

  it.each([
    ["/draws/history", "/draws/history"],
    ["/draws/games/abc", "/draws/games"],
    ["/draws/ai-vs-random", "/draws/ai-vs-random"],
  ])("highlights only the active menu item on %s", (path, active) => {
    const { container } = render(
      <MemoryRouter initialEntries={[path]}>
        <SidebarProvider>
          <UserSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    const current = container.querySelectorAll('a[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", active);
    expect(container.querySelectorAll('a[data-active="true"]')).toHaveLength(1);
  });
});
