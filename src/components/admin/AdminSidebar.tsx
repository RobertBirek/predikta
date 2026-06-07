import { useLocation } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import { SidebarAppFooter } from '@/components/SidebarAppFooter';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { APP_ROUTES } from '@/features/routing/route-config';
import { useSystemModules } from '@/hooks/useSystemModules';
import { usePermissions } from '@/hooks/usePermissions';
import { useUserRole } from '@/hooks/useUserRole';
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

export default function AdminSidebar() {
  const { squareLogo, appName } = useBrandingLogo();
  const { state } = useSidebar();
  const { moduleState } = useSystemModules();
  const { roles, isSuperAdmin } = useUserRole();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
  const collapsed = state === 'collapsed';
  const permissionIdByCode = new Map(permissions.map((permission) => [permission.code, permission.id]));
  const canAccessRoute = (route: (typeof APP_ROUTES)[number]) => {
    if (isSuperAdmin || permissionsLoading) return true;
    if (!route.requiredPermissions?.length) return true;
    return route.requiredPermissions.every((code) => {
      const permissionId = permissionIdByCode.get(code);
      return !!permissionId && rolePermissions.some((rp) => (roles as string[]).includes(rp.role) && rp.permission_id === permissionId);
    });
  };

  const groupedRoutes = APP_ROUTES
    .filter((route) => route.section === 'admin')
    .filter((route) => (route.moduleKey ? moduleState[route.moduleKey] !== false : true))
    .filter(canAccessRoute)
    .reduce<Record<string, typeof APP_ROUTES>>((acc, route) => {
      const group = route.navGroup ?? 'Inne';
      acc[group] = [...(acc[group] ?? []), route];
      return acc;
    }, {});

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
                      isActive={route.path === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(route.path)}
                    >
                      <NavLink
                        to={route.path}
                        end={route.path === '/admin'}
                        className="hover:bg-muted/50"
                        activeClassName="bg-muted text-primary font-medium"
                      >
                        {route.icon && <route.icon className="mr-2 h-4 w-4" />}
                        {!collapsed && <span>{route.label}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="p-0">
        <SidebarAppFooter collapsed={collapsed} />
      </SidebarFooter>
    </Sidebar>
  );
}
