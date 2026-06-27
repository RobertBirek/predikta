import { describe, it, expect } from "vitest";
import {
  APP_ROUTES,
  ADMIN_NAV_AREAS,
  APP_SECTIONS,
  CORE_APP_ROUTES,
  CORE_APP_SECTIONS,
  USER_NAV_AREAS,
  getAppSectionDefinition,
} from "@/features/routing/route-config";
import {
  APP_EXTENSION_ROUTES,
  APP_EXTENSION_SECTIONS,
  APP_EXTENSION_USER_NAV_AREAS,
} from "@/features/routing/app-route-config";
import {
  canAccessRoute,
  isRouteEnabledByModule,
  isRouteVisibleInSidebar,
  getVisibleBusinessRoutes,
  getVisibleAdminRoutes,
  getSidebarVisibleAdminRoutes,
  getVisibleUserRoutes,
  getVisibleUserAreas,
  getSearchableRoutes,
  getVisibleAdminAreas,
  getRoutesForArea,
  getRoutesForUserArea,
} from "@/features/routing/navigation-visibility";
import type { Permission, RolePermission } from "@/hooks/usePermissions";

function makeCtx(overrides?: Partial<Parameters<typeof canAccessRoute>[1]>) {
  return {
    isAdmin: true,
    isSuperAdmin: false,
    permissions: [] as Permission[],
    rolePermissions: [] as RolePermission[],
    roles: [] as string[],
    moduleState: {} as Record<string, boolean>,
    ...overrides,
  };
}

describe("canAccessRoute", () => {
  it("allows super admin to access any route", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin/users")!;
    expect(canAccessRoute(route, makeCtx({ isSuperAdmin: true }))).toBe(true);
  });

  it("blocks route without permission when user lacks it", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin/users")!;
    const ctx = makeCtx({
      isAdmin: true,
      isSuperAdmin: false,
      permissions: [{ id: "p1", code: "users.read", name: "Read users", description: "", category: "" }],
      rolePermissions: [],
      roles: ["admin"],
    });
    expect(canAccessRoute(route, ctx)).toBe(false);
  });

  it("allows route when user has the required permission", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin/users")!;
    const ctx = makeCtx({
      isAdmin: true,
      isSuperAdmin: false,
      permissions: [{ id: "p1", code: "users.read", name: "Read users", description: "", category: "" }],
      rolePermissions: [{ role: "admin", permission_id: "p1" }],
      roles: ["admin"],
    });
    expect(canAccessRoute(route, ctx)).toBe(true);
  });

  it("allows route without requiredPermissions", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin")!;
    expect(canAccessRoute(route, makeCtx({ isSuperAdmin: false }))).toBe(true);
  });
});

describe("isRouteEnabledByModule", () => {
  it("enables route without moduleKey", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin")!;
    expect(isRouteEnabledByModule(route, {})).toBe(true);
  });

  it("disables route when module is explicitly off", () => {
    const route = APP_ROUTES.find((r) => r.moduleKey === "analytics_admin")!;
    expect(isRouteEnabledByModule(route, { analytics_admin: false })).toBe(false);
  });

  it("enables route when module is on", () => {
    const route = APP_ROUTES.find((r) => r.moduleKey === "analytics_admin")!;
    expect(isRouteEnabledByModule(route, { analytics_admin: true })).toBe(true);
  });

  it("enables route when module is absent from state (default on)", () => {
    const route = APP_ROUTES.find((r) => r.moduleKey === "webhooks_admin")!;
    expect(isRouteEnabledByModule(route, {})).toBe(true);
  });
});

describe("isRouteVisibleInSidebar", () => {
  it("shows routes with sidebarVisible: true (default)", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin")!;
    expect(isRouteVisibleInSidebar(route)).toBe(true);
  });

  it("hides routes with sidebarVisible: false", () => {
    const route = APP_ROUTES.find((r) => r.path === "/admin/users/:userId")!;
    expect(isRouteVisibleInSidebar(route)).toBe(false);
  });
});

describe("getVisibleAdminRoutes", () => {
  it("filters out disabled modules", () => {
    const ctx = makeCtx({
      moduleState: { analytics_admin: false },
    });
    const routes = getVisibleAdminRoutes(ctx);
    const analytics = routes.find((r) => r.moduleKey === "analytics_admin");
    expect(analytics).toBeUndefined();
  });

  it("includes admin routes only", () => {
    const ctx = makeCtx();
    const routes = getVisibleAdminRoutes(ctx);
    expect(routes.every((r) => r.section === "admin")).toBe(true);
  });
});

describe("getSidebarVisibleAdminRoutes", () => {
  it("excludes routes with sidebarVisible: false", () => {
    const ctx = makeCtx();
    const routes = getSidebarVisibleAdminRoutes(ctx);
    const detail = routes.find((r) => r.path === "/admin/users/:userId");
    expect(detail).toBeUndefined();
  });
});

describe("getVisibleUserRoutes", () => {
  it("excludes admin-required routes for non-admin", () => {
    const ctx = makeCtx({ isAdmin: false });
    const routes = getVisibleUserRoutes(ctx);
    expect(routes.every((r) => r.section === "user")).toBe(true);
  });
});

describe("getVisibleBusinessRoutes", () => {
  it("includes future business routes in visibility helpers and search", () => {
    APP_ROUTES.push({
      path: "/business/orders",
      label: "Zamówienia",
      section: "business",
      moduleKey: "orders_business",
      searchable: true,
    });

    try {
      const ctx = makeCtx({ moduleState: { orders_business: true } });
      expect(getVisibleBusinessRoutes(ctx).map((route) => route.path)).toContain("/business/orders");
      expect(getSearchableRoutes(ctx).map((route) => route.path)).toContain("/business/orders");
    } finally {
      APP_ROUTES.pop();
    }
  });
});

describe("getVisibleUserAreas", () => {
  it("returns only non-empty user areas", () => {
    const ctx = makeCtx({ isAdmin: false });
    const areas = getVisibleUserAreas(ctx);
    expect(areas.length).toBeGreaterThan(0);
    expect(USER_NAV_AREAS.length).toBeGreaterThanOrEqual(areas.length);
    expect(areas.every((a) => a.routes.length > 0)).toBe(true);
  });

  it("sorts routes by userNavOrder within each area", () => {
    const ctx = makeCtx();
    const areas = getVisibleUserAreas(ctx);
    for (const area of areas) {
      for (let i = 1; i < area.routes.length; i++) {
        const prev = area.routes[i - 1].userNavOrder ?? 999;
        const curr = area.routes[i].userNavOrder ?? 999;
        expect(prev).toBeLessThanOrEqual(curr);
      }
    }
  });

  it("includes only user routes", () => {
    const ctx = makeCtx({ isAdmin: true });
    const areas = getVisibleUserAreas(ctx);
    expect(areas.flatMap((area) => area.routes).every((route) => route.section === "user")).toBe(true);
  });
});

describe("getRoutesForUserArea", () => {
  it("returns only routes matching the given user area", () => {
    const ctx = makeCtx();
    const routes = getRoutesForUserArea(ctx, "overview");
    expect(routes.every((r) => r.userNavArea === "overview")).toBe(true);
  });

  it("sorts routes by userNavOrder", () => {
    const ctx = makeCtx();
    const routes = getRoutesForUserArea(ctx, "overview");
    for (let i = 1; i < routes.length; i++) {
      const prev = routes[i - 1].userNavOrder ?? 999;
      const curr = routes[i].userNavOrder ?? 999;
      expect(prev).toBeLessThanOrEqual(curr);
    }
  });

  it("includes the favorites route in the draws area", () => {
    const ctx = makeCtx();
    const routes = getRoutesForUserArea(ctx, "draws");
    expect(routes.map((route) => route.path)).toEqual(
      expect.arrayContaining([
        "/draws/generator",
        "/draws/favorites",
        "/draws/tickets",
        "/draws/games",
        "/draws/winnings",
        "/draws/plays",
        "/draws/analytics-lab",
        "/draws/catalog",
        "/draws/locations",
      ]),
    );
  });

  it("hides the AI route without ai.runtime.invoke", () => {
    const ctx = makeCtx({
      isAdmin: true,
      permissions: [],
      rolePermissions: [],
      roles: ["admin"],
    });

    expect(getRoutesForUserArea(ctx, "draws").map((route) => route.path)).not.toContain("/draws/ai");
  });
});

describe("getSearchableRoutes", () => {
  it("includes admin and user routes", () => {
    const ctx = makeCtx({ isAdmin: true });
    const routes = getSearchableRoutes(ctx);
    expect(routes.some((r) => r.section === "admin")).toBe(true);
    expect(routes.some((r) => r.section === "user")).toBe(true);
  });

  it("excludes non-searchable routes", () => {
    const ctx = makeCtx({ isAdmin: true });
    const routes = getSearchableRoutes(ctx);
    const detail = routes.find((r) => r.path === "/admin/users/:userId");
    expect(detail).toBeUndefined();
  });

  it("excludes routes from disabled modules", () => {
    const ctx = makeCtx({
      isAdmin: true,
      moduleState: { analytics_admin: false },
    });
    const routes = getSearchableRoutes(ctx);
    const analytics = routes.find((r) => r.moduleKey === "analytics_admin");
    expect(analytics).toBeUndefined();
  });
});

describe("getVisibleAdminAreas", () => {
  it("returns only non-empty areas", () => {
    const ctx = makeCtx({ isSuperAdmin: true });
    const areas = getVisibleAdminAreas(ctx);
    expect(areas.length).toBeGreaterThan(0);
    expect(ADMIN_NAV_AREAS.length).toBeGreaterThanOrEqual(areas.length);
    expect(areas.some((area) => area.key === "draws")).toBe(true);
  });

  it("excludes area when all its routes are filtered out", () => {
    const ctx = makeCtx({
      moduleState: Object.fromEntries(
        APP_ROUTES.filter((r) => r.section === "admin" && r.navArea === "tools")
          .map((r) => r.moduleKey!)
          .filter(Boolean)
          .map((k) => [k, false]),
      ),
    });
    const areas = getVisibleAdminAreas(ctx);
    const tools = areas.find((a) => a.key === "tools");
    expect(tools).toBeUndefined();
  });

  it("includes the draws area routes when the module is enabled", () => {
    const ctx = makeCtx({
      isSuperAdmin: true,
      moduleState: { domain_draws_admin: true },
    });

    const routes = getRoutesForArea(ctx, "draws");

    expect(routes.map((route) => route.path)).toEqual(
      expect.arrayContaining([
        "/admin/draws",
        "/admin/draws/import",
        "/admin/draws/sync",
        "/admin/draws/statistics",
        "/admin/draws/settings",
      ]),
    );
  });

  it("sorts routes by navOrder within each area", () => {
    const ctx = makeCtx();
    const areas = getVisibleAdminAreas(ctx);
    for (const area of areas) {
      for (let i = 1; i < area.routes.length; i++) {
        const prev = area.routes[i - 1].navOrder ?? 999;
        const curr = area.routes[i].navOrder ?? 999;
        expect(prev).toBeLessThanOrEqual(curr);
      }
    }
  });
});

describe("getRoutesForArea", () => {
  it("returns only routes matching the given area", () => {
    const ctx = makeCtx();
    const routes = getRoutesForArea(ctx, "overview");
    expect(routes.every((r) => r.navArea === "overview")).toBe(true);
  });

  it("sorts routes by navOrder", () => {
    const ctx = makeCtx();
    const routes = getRoutesForArea(ctx, "overview");
    for (let i = 1; i < routes.length; i++) {
      const prev = routes[i - 1].navOrder ?? 999;
      const curr = routes[i].navOrder ?? 999;
      expect(prev).toBeLessThanOrEqual(curr);
    }
  });
});

describe("APP_ROUTES integrity", () => {
  it("composes core and app extension definitions", () => {
    expect(APP_SECTIONS).toEqual([...APP_EXTENSION_SECTIONS, ...CORE_APP_SECTIONS]);
    expect(USER_NAV_AREAS).toEqual(APP_EXTENSION_USER_NAV_AREAS);
    expect(APP_ROUTES).toEqual([...APP_EXTENSION_ROUTES, ...CORE_APP_ROUTES]);
  });

  it("defines app sections including a future business section contract", () => {
    expect(APP_SECTIONS.map((section) => section.key)).toEqual(["user", "business", "admin"]);
    expect(getAppSectionDefinition("business")).toMatchObject({
      key: "business",
      rootPath: "/business",
    });
  });

  it("no duplicate paths in admin section", () => {
    const adminRoutes = APP_ROUTES.filter((r) => r.section === "admin");
    const paths = adminRoutes.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("every admin route has a valid navArea", () => {
    const adminRoutes = APP_ROUTES.filter((r) => r.section === "admin");
    const validAreas = ADMIN_NAV_AREAS.map((a) => a.key);
    for (const route of adminRoutes) {
      if (route.sidebarVisible === false) continue; // detail pages may have no area
      expect(route.navArea).toBeDefined();
      expect(validAreas).toContain(route.navArea);
    }
  });

  it("no route has sidebarVisible: false with searchable: true", () => {
    const bad = APP_ROUTES.filter((r) => r.sidebarVisible === false && r.searchable !== false);
    expect(bad).toHaveLength(0);
  });

  it("all admin routes in sidebars have navArea set", () => {
    const sideRoutes = APP_ROUTES.filter((r) => r.section === "admin" && r.sidebarVisible !== false);
    const missing = sideRoutes.filter((r) => !r.navArea);
    expect(missing).toHaveLength(0);
  });

  it("all user sidebar routes have userNavArea set", () => {
    const sideRoutes = APP_ROUTES.filter((r) => r.section === "user" && r.sidebarVisible !== false);
    const missing = sideRoutes.filter((r) => !r.userNavArea);
    expect(missing).toHaveLength(0);
  });
});
