import { useLocation } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import { SidebarAppFooter } from '@/components/SidebarAppFooter';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { useUserRole } from '@/hooks/useUserRole';
import { getSidebarVisibleUserRoutes } from '@/features/routing/navigation-visibility';
import { useSystemModules } from '@/hooks/useSystemModules';
import { usePermissions } from '@/hooks/usePermissions';
import { useMobileNavClose } from '@/hooks/useMobileNavClose';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { Shield } from 'lucide-react';
import { PermissionGate } from '@/features/shared/auth/PermissionGate';

export default function UserSidebar() {
  const { squareLogo, appName } = useBrandingLogo();
  const { state } = useSidebar();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { moduleState } = useSystemModules();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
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

  const userRoutes = getSidebarVisibleUserRoutes(ctx);

  const groupedRoutes = userRoutes.reduce<Record<string, typeof userRoutes>>(
    (acc, route) => {
      const group = route.navGroup ?? 'Inne';
      acc[group] = [...(acc[group] ?? []), route];
      return acc;
    },
    {},
  );

  if (permissionsLoading) return null;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b px-3 py-3">
        <div className="flex items-center gap-2 overflow-hidden">
          {squareLogo ? (
            <img src={squareLogo} alt={appName} className="h-7 w-7 rounded object-contain flex-shrink-0" />
          ) : (
            <div className="h-7 w-7 rounded bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm flex-shrink-0">
              {appName?.charAt(0) || 'S'}
            </div>
          )}
          {!collapsed && <span className="font-semibold text-sm truncate">{appName}</span>}
        </div>
      </SidebarHeader>
      <SidebarContent>
        {Object.entries(groupedRoutes).map(([groupName, routes]) => (
          <SidebarGroup key={groupName}>
            <SidebarGroupLabel>{groupName}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {routes.map((route) => (
                  <SidebarMenuItem key={route.path}>
                    <SidebarMenuButton
                      asChild
                      isActive={
                        route.path === '/dashboard'
                          ? location.pathname === '/dashboard'
                          : location.pathname.startsWith(route.path)
                      }
                      tooltip={collapsed ? route.label : undefined}
                    >
                      <NavLink
                        to={route.path}
                        end={route.path === '/dashboard'}
                        className="hover:bg-sidebar-accent/50 border-l-2 border-transparent pl-3"
                        activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground"
                      >
                        {route.icon ? <route.icon className="mr-2 h-4 w-4 flex-shrink-0" /> : null}
                        {!collapsed && <span className="truncate">{route.label}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        <PermissionGate requireAdmin>
          <SidebarGroup>
            <SidebarGroupLabel>Administracja</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname.startsWith('/admin')}
                    tooltip={collapsed ? 'Strefa Admina' : undefined}
                  >
                    <NavLink
                      to="/admin"
                      className="hover:bg-sidebar-accent/50 border-l-2 border-transparent pl-3"
                      activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium border-l-sidebar-foreground"
                    >
                      <Shield className="mr-2 h-4 w-4 flex-shrink-0" />
                      {!collapsed && <span>Strefa Admina</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </PermissionGate>
      </SidebarContent>
      <SidebarFooter className="p-0">
        <SidebarAppFooter collapsed={collapsed} />
      </SidebarFooter>
    </Sidebar>
  );
}
