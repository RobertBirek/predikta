import { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import { SidebarAppFooter } from '@/components/SidebarAppFooter';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { useSystemModules } from '@/hooks/useSystemModules';
import { usePermissions } from '@/hooks/usePermissions';
import { useUserRole } from '@/hooks/useUserRole';
import { useMobileNavClose } from '@/hooks/useMobileNavClose';
import {
  Sidebar,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  getVisibleAdminAreas,
  getRoutesForArea,
} from '@/features/routing/navigation-visibility';
import type { AdminNavArea } from '@/features/routing/route-config';
import {
  LayoutDashboard,
  Shield,
  Settings,
  Globe,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const AREA_ICONS: Record<AdminNavArea, LucideIcon> = {
  overview: LayoutDashboard,
  operations: Shield,
  configuration: Settings,
  content: Globe,
  tools: Wrench,
};

const STORAGE_KEY = 'admincore:sidebar:activeArea';

export default function AdminSidebar() {
  const { squareLogo, appName } = useBrandingLogo();
  const { state } = useSidebar();
  const { moduleState } = useSystemModules();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();
  const collapsed = state === 'collapsed';
  useMobileNavClose();

  const ctx = {
    isAdmin,
    isSuperAdmin,
    permissions,
    rolePermissions,
    roles,
    moduleState,
  };

  const areas = getVisibleAdminAreas(ctx);

  const [activeArea, setActiveArea] = useState<AdminNavArea | null>(null);
  const [flyoutArea, setFlyoutArea] = useState<AdminNavArea | null>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);

  const currentPath = location.pathname;
  function findActiveArea(): AdminNavArea | null {
    const matching = areas.find((a) =>
      a.routes.some((r) =>
        r.path === '/admin'
          ? currentPath === '/admin'
          : currentPath.startsWith(r.path),
      ),
    );
    return matching?.key ?? areas[0]?.key ?? null;
  }

  const resolvedArea = activeArea ?? findActiveArea();
  const effectiveFlyout = collapsed ? (flyoutArea ?? resolvedArea) : null;

  const activeRoutes = resolvedArea
    ? getRoutesForArea(ctx, resolvedArea)
    : [];
  const flyoutRoutes = effectiveFlyout
    ? getRoutesForArea(ctx, effectiveFlyout)
    : [];

  // Save active area to localStorage
  useEffect(() => {
    if (resolvedArea) {
      localStorage.setItem(STORAGE_KEY, resolvedArea);
    }
  }, [resolvedArea]);

  // Restore active area from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && areas.some((a) => a.key === saved)) {
      setActiveArea(saved as AdminNavArea);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close flyout on Escape or click outside
  useEffect(() => {
    if (!collapsed || !flyoutArea) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyoutArea(null);
    };
    const handleClick = (e: MouseEvent) => {
      if (flyoutRef.current && !flyoutRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('[data-area-trigger]')) {
          setFlyoutArea(null);
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [collapsed, flyoutArea]);

  if (permissionsLoading) return null;

  const grouped = activeRoutes.reduce<Record<string, typeof activeRoutes>>(
    (acc, route) => {
      const group = route.navGroup ?? 'Inne';
      acc[group] = [...(acc[group] ?? []), route];
      return acc;
    },
    {},
  );

  const flyoutGrouped = flyoutRoutes.reduce<Record<string, typeof flyoutRoutes>>(
    (acc, route) => {
      const group = route.navGroup ?? 'Inne';
      acc[group] = [...(acc[group] ?? []), route];
      return acc;
    },
    {},
  );

  const activeAreaLabel = areas.find((a) => a.key === resolvedArea)?.label ?? '';
  const flyoutLabel = effectiveFlyout
    ? areas.find((a) => a.key === effectiveFlyout)?.label ?? ''
    : '';

  const handleAreaClick = (areaKey: AdminNavArea) => {
    setActiveArea(areaKey);
    if (collapsed) {
      setFlyoutArea(flyoutArea === areaKey ? null : areaKey);
    } else {
      setFlyoutArea(null);
      if (areaKey === 'overview' && areas.find((a) => a.key === areaKey)?.routes[0]) {
        navigate(areas.find((a) => a.key === areaKey)!.routes[0].path);
      }
    }
  };

  const isAnyFlyoutOpen = collapsed && flyoutArea !== null;

  return (
    <Sidebar collapsible="icon">
      <div className="flex h-full relative">
        {/*
         * Vertical icon rail — always visible.
         */}
        <nav className="flex flex-col items-center w-10 shrink-0 border-r border-sidebar-border/40 py-2 z-10 bg-sidebar">
          <button
            onClick={() => navigate('/admin')}
            title="Przegląd"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-foreground/40 hover:text-sidebar-foreground mb-2"
          >
            {squareLogo ? (
              <img src={squareLogo} alt={appName} className="h-5 w-5 rounded object-contain" />
            ) : (
              <span className="text-xs font-bold">{appName?.charAt(0) || 'S'}</span>
            )}
          </button>

          <div className="flex flex-col items-center gap-1 flex-1">
            {areas.map((area) => {
              const Icon = AREA_ICONS[area.key];
              const isActive = area.key === resolvedArea;
              return (
                <button
                  key={area.key}
                  data-area-trigger
                  onClick={() => handleAreaClick(area.key)}
                  title={area.label}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                      : 'text-sidebar-foreground/40 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </nav>

        {/*
         * Content panel — expanded mode only.
         */}
        {!collapsed && (
          <div className="flex flex-1 flex-col overflow-hidden transition-opacity duration-200 ease-linear"
            key={resolvedArea}
          >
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
                  <SidebarGroupLabel className={cn(
                    'text-[10px] uppercase tracking-widest text-sidebar-foreground/40',
                    idx > 0 && 'pt-3 border-t border-sidebar-border/20 mt-1',
                  )}>
                    {groupName}
                  </SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {routes.map((route) => {
                        const isRouteActive =
                          route.path === '/admin'
                            ? location.pathname === '/admin'
                            : location.pathname.startsWith(route.path);
                        return (
                          <SidebarMenuItem key={route.path}>
                            <SidebarMenuButton
                              asChild
                              isActive={isRouteActive}
                            >
                              <NavLink
                                to={route.path}
                                end={route.path === '/admin'}
                                className="hover:bg-sidebar-accent/50 border-l-2 border-transparent pl-3 rounded-none"
                                activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground"
                              >
                                {route.icon ? (
                                  <route.icon className="mr-2 h-4 w-4 flex-shrink-0" />
                                ) : null}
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
              {Object.keys(grouped).length === 0 && (
                <p className="px-2 py-4 text-xs text-sidebar-foreground/50 text-center">
                  Brak dostępnych pozycji w tym obszarze
                </p>
              )}
            </div>

            <SidebarAppFooter collapsed={false} />
          </div>
        )}

        {/*
         * Flyout — collapsed mode only. Appears to the right of the icon rail.
         */}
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
                  <p className="text-[10px] uppercase tracking-widest text-sidebar-foreground/40 px-2 py-1.5">
                    {groupName}
                  </p>
                  {routes.map((route) => {
                    const isRouteActive =
                      route.path === '/admin'
                        ? location.pathname === '/admin'
                        : location.pathname.startsWith(route.path);
                    return (
                      <button
                        key={route.path}
                        onClick={() => {
                          navigate(route.path);
                          setFlyoutArea(null);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 px-2 py-1.5 text-xs rounded-md transition-colors border-l-2 border-transparent',
                          isRouteActive
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground'
                            : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground',
                        )}
                      >
                        {route.icon ? (
                          <route.icon className="h-3.5 w-3.5 flex-shrink-0" />
                        ) : null}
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
