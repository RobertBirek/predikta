import type { Permission, RolePermission } from '@/hooks/usePermissions';
import { APP_ROUTES, type AdminNavArea, ADMIN_NAV_AREAS } from './route-config';

type VisibilityContext = {
  isAdmin: boolean;
  isSuperAdmin: boolean;
  permissions: Permission[];
  rolePermissions: RolePermission[];
  roles: string[];
  moduleState: Record<string, boolean>;
};

const EMPTY_PERMS: Permission[] = [];
const EMPTY_ROLE_PERMS: RolePermission[] = [];

function buildPermissionLookup(permissions: Permission[]) {
  const map = new Map<string, string>();
  for (const p of permissions) {
    map.set(p.code, p.id);
  }
  return map;
}

function canAccessRoute(
  route: (typeof APP_ROUTES)[number],
  ctx: VisibilityContext,
): boolean {
  if (ctx.isSuperAdmin) return true;
  if (!route.requiredPermissions?.length) return true;
  if (route.requiresAdmin && !ctx.isAdmin) return false;
  const permMap = buildPermissionLookup(ctx.permissions ?? EMPTY_PERMS);
  const userRolePerms = ctx.rolePermissions ?? EMPTY_ROLE_PERMS;
  const userRoles = ctx.roles ?? [];
  return route.requiredPermissions.every((code) => {
    const permissionId = permMap.get(code);
    return (
      !!permissionId &&
      userRolePerms.some(
        (rp) => userRoles.includes(rp.role) && rp.permission_id === permissionId,
      )
    );
  });
}

function isRouteEnabledByModule(
  route: (typeof APP_ROUTES)[number],
  moduleState: Record<string, boolean>,
): boolean {
  if (!route.moduleKey) return true;
  return moduleState[route.moduleKey] !== false;
}

function isRouteVisibleInSidebar(
  route: (typeof APP_ROUTES)[number],
): boolean {
  return route.sidebarVisible !== false;
}

function getVisibleAdminRoutes(ctx: VisibilityContext) {
  return APP_ROUTES.filter((route) => {
    if (route.section !== 'admin') return false;
    if (!isRouteEnabledByModule(route, ctx.moduleState)) return false;
    if (!canAccessRoute(route, ctx)) return false;
    return true;
  });
}

function getSidebarVisibleAdminRoutes(ctx: VisibilityContext) {
  return getVisibleAdminRoutes(ctx).filter(isRouteVisibleInSidebar);
}

function getVisibleUserRoutes(ctx: VisibilityContext) {
  return APP_ROUTES.filter((route) => {
    if (route.section !== 'user') return false;
    if (route.requiresAdmin && !ctx.isAdmin) return false;
    if (!isRouteEnabledByModule(route, ctx.moduleState)) return false;
    return true;
  });
}

function getSidebarVisibleUserRoutes(ctx: VisibilityContext) {
  return getVisibleUserRoutes(ctx).filter(isRouteVisibleInSidebar);
}

type AdminAreaWithRoutes = {
  key: AdminNavArea;
  label: string;
  routes: (typeof APP_ROUTES)[number][];
};

function getVisibleAdminAreas(ctx: VisibilityContext): AdminAreaWithRoutes[] {
  const visible = getSidebarVisibleAdminRoutes(ctx);
  return ADMIN_NAV_AREAS
    .map((area) => ({
      key: area.key,
      label: area.label,
      routes: visible
        .filter((r) => r.navArea === area.key)
        .sort((a, b) => (a.navOrder ?? 999) - (b.navOrder ?? 999)),
    }))
    .filter((area) => area.routes.length > 0);
}

function getRoutesForArea(
  ctx: VisibilityContext,
  areaKey: AdminNavArea,
) {
  return getSidebarVisibleAdminRoutes(ctx)
    .filter((r) => r.navArea === areaKey)
    .sort((a, b) => (a.navOrder ?? 999) - (b.navOrder ?? 999));
}

function getSearchableRoutes(ctx: VisibilityContext) {
  return getVisibleAdminRoutes(ctx)
    .concat(getVisibleUserRoutes(ctx))
    .filter((r) => r.searchable !== false);
}

export type { VisibilityContext, AdminAreaWithRoutes };

export {
  canAccessRoute,
  isRouteEnabledByModule,
  isRouteVisibleInSidebar,
  getVisibleAdminRoutes,
  getSidebarVisibleAdminRoutes,
  getVisibleUserRoutes,
  getSidebarVisibleUserRoutes,
  getVisibleAdminAreas,
  getRoutesForArea,
  getSearchableRoutes,
};
