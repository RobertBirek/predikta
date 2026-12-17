import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { Dices, LayoutDashboard, Settings, User } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { SidebarAppFooter } from "@/components/SidebarAppFooter";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaMark } from "@/components/brand/PrediktaLogo";
import { useUserRole } from "@/hooks/useUserRole";
import { getRoutesForUserArea, getVisibleUserAreas } from "@/features/routing/navigation-visibility";
import type { UserNavArea } from "@/features/routing/route-config";
import { useSystemModules } from "@/hooks/useSystemModules";
import { usePermissions } from "@/hooks/usePermissions";
import { useMobileNavClose } from "@/hooks/useMobileNavClose";
import {
  Sidebar,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const AREA_ICONS: Record<UserNavArea, LucideIcon> = {
  overview: LayoutDashboard,
  draws: Dices,
  account: User,
  settings: Settings,
};

export default function UserSidebar() {
  const { squareLogo, appName } = useBrandingLogo();
  const { state, isMobile } = useSidebar();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { moduleState } = useSystemModules();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();
  const collapsed = !isMobile && state === "collapsed";
  const flyoutRef = useRef<HTMLDivElement>(null);
  const [flyoutArea, setFlyoutArea] = useState<UserNavArea | null>(null);

  useMobileNavClose();

  const ctx = {
    isAdmin,
    isSuperAdmin,
    permissions,
    rolePermissions,
    roles,
    moduleState,
  };

  const areas = getVisibleUserAreas(ctx);
  const currentPath = location.pathname;

  function findActiveArea(): UserNavArea | null {
    if (currentPath.startsWith("/draws")) {
      const domainArea = areas.find((area) => area.key === "draws");
      if (domainArea) return "draws";
    }

    const matching = areas.find((area) =>
      area.routes.some((route) =>
        route.path === "/dashboard" ? currentPath === "/dashboard" : currentPath.startsWith(route.path),
      ),
    );

    return matching?.key ?? areas[0]?.key ?? null;
  }

  const resolvedArea = findActiveArea();
  const effectiveFlyout = collapsed ? (flyoutArea ?? resolvedArea) : null;
  const activeRoutes = resolvedArea ? getRoutesForUserArea(ctx, resolvedArea) : [];
  const flyoutRoutes = effectiveFlyout ? getRoutesForUserArea(ctx, effectiveFlyout) : [];

  useEffect(() => {
    if (!collapsed || !flyoutArea) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFlyoutArea(null);
    };

    const handleClick = (event: MouseEvent) => {
      if (flyoutRef.current && !flyoutRef.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement;
        if (!target.closest("[data-user-area-trigger]")) {
          setFlyoutArea(null);
        }
      }
    };

    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [collapsed, flyoutArea]);

  if (permissionsLoading) return null;

  const grouped = activeRoutes.reduce<Record<string, typeof activeRoutes>>((acc, route) => {
    const group = route.navGroup ?? "Inne";
    acc[group] = [...(acc[group] ?? []), route];
    return acc;
  }, {});

  const flyoutGrouped = flyoutRoutes.reduce<Record<string, typeof flyoutRoutes>>((acc, route) => {
    const group = route.navGroup ?? "Inne";
    acc[group] = [...(acc[group] ?? []), route];
    return acc;
  }, {});

  const activeAreaLabel = areas.find((area) => area.key === resolvedArea)?.label ?? "";
  const flyoutLabel = effectiveFlyout ? (areas.find((area) => area.key === effectiveFlyout)?.label ?? "") : "";

  const handleAreaClick = (areaKey: UserNavArea) => {
    if (collapsed) {
      setFlyoutArea(flyoutArea === areaKey ? null : areaKey);
      return;
    }

    setFlyoutArea(null);

    const firstRoute = areas.find((area) => area.key === areaKey)?.routes[0];
    if (firstRoute) {
      navigate(firstRoute.path);
    }
  };

  const isAnyFlyoutOpen = collapsed && flyoutArea !== null;

  return (
    <Sidebar collapsible="icon">
      <div className="flex h-full relative">
        <nav className="flex flex-col items-center w-10 shrink-0 border-r border-sidebar-border/40 py-2 z-10 bg-sidebar">
          <button
            onClick={() => navigate("/dashboard")}
            title="Przegląd"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-foreground/40 hover:text-sidebar-foreground mb-2"
          >
            {squareLogo ? (
              <img src={squareLogo} alt={appName} className="h-5 w-5 rounded object-contain" />
            ) : (
              <PrediktaMark size={20} alt={null} />
            )}
          </button>

          <div className="flex flex-col items-center gap-1 flex-1">
            {areas.map((area) => {
              const Icon = AREA_ICONS[area.key];
              const isActive = area.key === resolvedArea;
              const isDomainModule = !["overview", "account", "settings"].includes(area.key);
              return (
                <React.Fragment key={area.key}>
                  {isDomainModule && <hr className="w-6 border-t border-sidebar-border/30 my-1" />}
                  <button
                    data-user-area-trigger
                    onClick={() => handleAreaClick(area.key)}
                    title={area.label}
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150",
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                        : "text-sidebar-foreground/40 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </nav>

        {!collapsed && (
          <div className="flex flex-1 flex-col overflow-hidden" key={resolvedArea}>
            <div className="flex items-center gap-2 h-12 shrink-0 px-3 border-b border-sidebar-border/40">
              {(() => {
                const Icon = resolvedArea ? AREA_ICONS[resolvedArea] : null;
                return Icon ? <Icon className="h-4 w-4 text-sidebar-foreground/60" /> : null;
              })()}
              <span className="text-sm font-semibold truncate">{activeAreaLabel}</span>
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-1">
              {Object.entries(grouped).map(([groupName, routes], idx) => (
                <SidebarGroup key={groupName}>
                  <SidebarGroupLabel
                    className={cn(
                      "text-[11px] uppercase tracking-widest text-sidebar-foreground/90",
                      idx > 0 && "pt-3 border-t border-sidebar-border/20 mt-1",
                    )}
                  >
                    {groupName}
                  </SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {routes.map((route) => {
                        const isRouteActive =
                          route.path === "/dashboard"
                            ? location.pathname === "/dashboard"
                            : location.pathname.startsWith(route.path);

                        return (
                          <SidebarMenuItem key={route.path}>
                            <SidebarMenuButton asChild isActive={isRouteActive}>
                              <NavLink
                                to={route.path}
                                end={route.path === "/dashboard"}
                                className="hover:bg-sidebar-accent/50 border-l-2 border-transparent pl-3 rounded-none"
                                activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground"
                              >
                                {route.icon ? <route.icon className="mr-2 h-4 w-4 flex-shrink-0" /> : null}
                                <span className="truncate">{route.label}</span>
                              </NavLink>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              ))}
            </div>

            <SidebarAppFooter collapsed={false} />
          </div>
        )}

        {isAnyFlyoutOpen && (
          <div
            ref={flyoutRef}
            className="absolute left-full top-0 z-50 w-60 bg-sidebar shadow-lg border border-sidebar-border rounded-r-lg overflow-hidden animate-in fade-in slide-in-from-left-1 duration-200"
          >
            <div className="flex items-center gap-2 h-11 px-3 border-b border-sidebar-border/40 bg-sidebar-accent/20">
              {(() => {
                const Icon = effectiveFlyout ? AREA_ICONS[effectiveFlyout] : null;
                return Icon ? <Icon className="h-3.5 w-3.5 text-sidebar-foreground/60" /> : null;
              })()}
              <span className="text-xs font-semibold truncate">{flyoutLabel}</span>
            </div>
            <div className="max-h-[60vh] overflow-y-auto px-1 py-1">
              {Object.entries(flyoutGrouped).map(([groupName, routes]) => (
                <div key={groupName} className="px-1">
                  <p className="text-[11px] uppercase tracking-widest text-sidebar-foreground/90 px-2 py-1.5">
                    {groupName}
                  </p>
                  {routes.map((route) => {
                    const isRouteActive =
                      route.path === "/dashboard"
                        ? location.pathname === "/dashboard"
                        : location.pathname.startsWith(route.path);
                    return (
                      <button
                        key={route.path}
                        onClick={() => {
                          navigate(route.path);
                          setFlyoutArea(null);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 px-2 py-1.5 text-xs rounded-md transition-colors border-l-2 border-transparent",
                          isRouteActive
                            ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground"
                            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                        )}
                      >
                        {route.icon ? <route.icon className="h-3.5 w-3.5 flex-shrink-0" /> : null}
                        <span className="truncate">{route.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Sidebar>
  );
}
