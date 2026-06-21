import type { Permission, RolePermission } from '@/hooks/usePermissions';
import {
  APP_SECTIONS,
  APP_ROUTES,
  type AppSection,
  type AdminNavArea,
  ADMIN_NAV_AREAS,
  type UserNavArea,
  USER_NAV_AREAS,
} from './route-config';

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
  return getVisibleRoutesForSection('admin', ctx);
}

function getVisibleBusinessRoutes(ctx: VisibilityContext) {
  return getVisibleRoutesForSection('business', ctx);
}

function getVisibleRoutesForSection(
  section: AppSection,
  ctx: VisibilityContext,
) {
  return APP_ROUTES.filter((route) => {
    if (route.section !== section) return false;
    if (route.requiresAdmin && !ctx.isAdmin) return false;
    if (!isRouteEnabledByModule(route, ctx.moduleState)) return false;
    if (!canAccessRoute(route, ctx)) return false;
    return true;
  });
}

function getSidebarVisibleAdminRoutes(ctx: VisibilityContext) {
  return getVisibleAdminRoutes(ctx).filter(isRouteVisibleInSidebar);
}

function getVisibleUserRoutes(ctx: VisibilityContext) {
  return getVisibleRoutesForSection('user', ctx);
}

function getSidebarVisibleUserRoutes(ctx: VisibilityContext) {
  return getVisibleUserRoutes(ctx).filter(isRouteVisibleInSidebar);
}

type AdminAreaWithRoutes = {
  key: AdminNavArea;
  label: string;
  routes: (typeof APP_ROUTES)[number][];
};

type UserAreaWithRoutes = {
  key: UserNavArea;
  label: string;
  routes: (typeof APP_ROUTES)[number][];
};

function buildVisibleAreas<TAreaKey extends string>(
  routes: (typeof APP_ROUTES)[number][],
  areas: { key: TAreaKey; label: string }[],
  getAreaKey: (route: (typeof APP_ROUTES)[number]) => TAreaKey | undefined,
  getOrder: (route: (typeof APP_ROUTES)[number]) => number | undefined,
) {
  return areas
    .map((area) => ({
      key: area.key,
      label: area.label,
      routes: routes
        .filter((route) => getAreaKey(route) === area.key)
        .sort((a, b) => (getOrder(a) ?? 999) - (getOrder(b) ?? 999)),
    }))
    .filter((area) => area.routes.length > 0);
}

function getVisibleUserAreas(ctx: VisibilityContext): UserAreaWithRoutes[] {
  const visible = getSidebarVisibleUserRoutes(ctx);
  return buildVisibleAreas(
    visible,
    USER_NAV_AREAS,
    (route) => route.userNavArea,
    (route) => route.userNavOrder,
  );
}

function getRoutesForUserArea(
  ctx: VisibilityContext,
  areaKey: UserNavArea,
) {
  return getSidebarVisibleUserRoutes(ctx)
    .filter((r) => r.userNavArea === areaKey)
    .sort((a, b) => (a.userNavOrder ?? 999) - (b.userNavOrder ?? 999));
}

function getVisibleAdminAreas(ctx: VisibilityContext): AdminAreaWithRoutes[] {
  const visible = getSidebarVisibleAdminRoutes(ctx);
  return buildVisibleAreas(
    visible,
    ADMIN_NAV_AREAS,
    (route) => route.navArea,
    (route) => route.navOrder,
  );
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
  return APP_SECTIONS.flatMap((section) => getVisibleRoutesForSection(section.key, ctx))
    .filter((r) => r.searchable !== false);
}

export type { VisibilityContext, AdminAreaWithRoutes, UserAreaWithRoutes };

export {
  canAccessRoute,
  isRouteEnabledByModule,
  isRouteVisibleInSidebar,
  getVisibleAdminRoutes,
  getVisibleBusinessRoutes,
  getSidebarVisibleAdminRoutes,
  getVisibleUserRoutes,
  getSidebarVisibleUserRoutes,
  getVisibleUserAreas,
  getVisibleAdminAreas,
  getRoutesForUserArea,
  getRoutesForArea,
  getSearchableRoutes,
};
