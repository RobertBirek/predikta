# Draws Admin Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rozdzielić moduł `draws` na user-facing i admin-facing część, z backendowymi permission guardami dla operacji import/sync/statistics.

**Architecture:**
User pozostaje na `/draws/*` z widokami konsumpcyjnymi. Admin dostaje osobny area w sidebarze i trasy `/admin/draws/*`, a krytyczne endpointy `/api/draws/*` sprawdzają `draws.*` przez istniejący model `user_roles` + `role_permissions`.

**Tech Stack:** React, React Router, TypeScript, Supabase SQL migrations, Node API, Vitest.

---

### Task 1: Permissiony i moduł admina

**Files:**

- Create: `supabase/migrations/20260626130000_draws_admin_permissions.sql`
- Modify: `src/config/modules.ts:16-36`

- [ ] **Step 1: Add failing contract checks**

```ts
expect(PLUGIN_MODULE_KEYS).toContain("domain_draws_admin");
```

- [ ] **Step 2: Add migration**

```sql
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('draws.read', 'Odczyt losowań', 'Podgląd danych i historii modułu losowań.', 'Losowania'),
  ('draws.sync', 'Synchronizacja losowań', 'Uruchamianie synchronizacji i przegląd jobów sync.', 'Losowania'),
  ('draws.import', 'Import losowań', 'Import CSV i innych plików do modułu losowań.', 'Losowania'),
  ('draws.manage', 'Zarządzanie losowaniami', 'Przeliczanie statystyk i operacje administracyjne.', 'Losowania'),
  ('draws.settings', 'Ustawienia losowań', 'Zmiana konfiguracji modułu losowań.', 'Losowania')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;
```

- [ ] **Step 3: Add plugin key**

```ts
export const PLUGIN_MODULE_KEYS = [
  "payments",
  "payments_admin",
  "api_admin",
  "ai_admin",
  "webhooks_admin",
  "analytics_admin",
  "widgetlab_admin",
  "feature_flags_admin",
  "announcements_admin",
  "storage_admin",
  "jobs_admin",
  "compliance_admin",
  "subscriptions_admin",
  "support_admin",
  "support",
  "ads_admin",
  "surveys_admin",
  "surveys",
  "domain_draws",
  "domain_draws_admin",
] as const;
```

- [ ] **Step 4: Verify migration and module key tests**

Run: `npm run test -- src/test/modules/moduleBuildDisable.test.ts`

Expected: pass, including `domain_draws_admin`.

### Task 2: Routing i sidebar

**Files:**

- Modify: `src/features/routing/route-config.ts`
- Modify: `src/features/routing/app-route-config.ts`
- Modify: `src/features/routing/navigation-visibility.ts`
- Modify: `src/components/user/UserSidebar.tsx`
- Modify: `src/components/admin/AdminSidebar.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Add admin nav area and admin draw routes**

```ts
export type AdminNavArea = "overview" | "operations" | "configuration" | "content" | "tools" | "draws";
```

```ts
{ key: "draws", label: "Losowania" }
```

```ts
{
  path: "/admin/draws",
  label: "Panel",
  section: "admin",
  moduleKey: "domain_draws_admin",
  navArea: "draws",
  navGroup: "Start",
  navOrder: 10,
  searchable: true,
  requiresAdmin: true,
  requiredPermissions: ["draws.read"],
}
```

- [ ] **Step 2: Remove user import/sync routes and keep only consumer routes**

```ts
// delete /draws/import and /draws/sync from APP_EXTENSION_ROUTES and from <Routes />
```

- [ ] **Step 3: Wire new admin routes in App.tsx**

```tsx
<Route path="/admin/draws" element={<DrawsDashboard />} />
<Route path="/admin/draws/import" element={<DrawsImport />} />
<Route path="/admin/draws/sync" element={<DrawsSync />} />
<Route path="/admin/draws/statistics" element={<DrawsStatistics />} />
<Route path="/admin/draws/settings" element={<Navigate to="/admin/draws" replace />} />
```

- [ ] **Step 4: Hide user-only admin operations from UserSidebar and expose draws area in AdminSidebar**

```tsx
// UserSidebar: remove the import/sync entries from the draws area
// AdminSidebar: add the Dices icon to AREA_ICONS and render the new draws area
```

- [ ] **Step 5: Verify visibility tests**

Run: `npm run test -- src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx src/test/components/admin/AdminSidebar.test.tsx`

Expected: user sidebar no longer shows import/sync; admin sidebar shows Losowania.

### Task 3: Backend permission guards

**Files:**

- Modify: `server/domains/draws/router.ts`
- Create: `server/domains/draws/permissions.ts`
- Modify: `src/test/security/drawsModule.test.ts`

- [ ] **Step 1: Add failing guard contract**

```ts
expect(src).toContain("draws.sync");
expect(src).toContain("draws.import");
expect(src).toContain("draws.manage");
```

- [ ] **Step 2: Implement permission resolver**

```ts
export async function hasDrawsPermission(
  client: SupabaseClient,
  userId: string,
  requiredCode: string,
): Promise<boolean> {
  // load user_roles -> role_permissions -> permissions, bypass for super_admin
}
```

- [ ] **Step 3: Guard critical endpoints**

```ts
if (!(await hasDrawsPermission(serviceClient, userId, "draws.sync"))) {
  throw new ApiError(403, "forbidden", "Brak uprawnień do synchronizacji losowań.");
}
```

- [ ] **Step 4: Verify backend contract test**

Run: `npm run test -- src/test/security/drawsModule.test.ts`

Expected: route source contains the new permission checks.

### Task 4: Final verification

**Files:** all touched files

- [ ] **Step 1: Run focused tests**

Run:
`npm run test -- src/test/modules/moduleBuildDisable.test.ts src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx src/test/components/admin/AdminSidebar.test.tsx src/test/security/drawsModule.test.ts`

- [ ] **Step 2: Run project checks**

Run:
`npm run typecheck`
`npm run lint`
`npm run test`
`npm run build`

- [ ] **Step 3: Fix any regressions and re-run the failing command(s)**

```bash
git status --short
```

Expected: only intentional draws-related files changed.
