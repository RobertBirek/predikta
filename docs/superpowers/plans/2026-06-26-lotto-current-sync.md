# LOTTO Current Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dodać bezpieczny sync aktualnych wyników dla aktywnych gier LOSOWAŃ, bez pełnego backfillu historycznego.

**Architecture:** Backend dostaje batch endpoint dla aktywnych gier i dalej używa istniejącego adaptera LOTTO OpenAPI oraz tabel `draw_sync_jobs` i `draw_results`. Frontend w adminowym widoku synchronizacji dostaje jeden przycisk do uruchomienia aktualnego syncu oraz czytelne podsumowanie per gra.

**Tech Stack:** TypeScript, Node API, Supabase client, React, TanStack Query, existing draws domain tables.

---

### Task 1: Backend batch sync endpoint

**Files:**

- Modify: `server/domains/draws/router.ts`

- [ ] **Step 1: Add the failing route path in router handling**

```ts
if (req.method === "POST" && route === "/sync-current") {
  await assertDrawsPermission(serviceClient, userId, "draws.sync");
  await handleSyncCurrent(req, res, runtimeConfig, serviceClient, userId);
  return true;
}
```

- [ ] **Step 2: Extract the existing per-game sync logic into a reusable helper and wire `/trigger-sync` through it**

```ts
type SyncGameResult = {
  job_id: string | null;
  status: "completed" | "failed";
  created: number;
  updated: number;
  skipped: number;
  error: string | null;
};
```

- [ ] **Step 3: Implement `/sync-current` so it loads active games and runs the reusable helper for each one**

```ts
const { data: games } = await client
  .from("draw_games")
  .select("id,name,key")
  .eq("is_active", true)
  .order("ui_order")
  .order("name");
```

- [ ] **Step 4: Return an aggregated response with totals and per-game results**

```ts
writeJson(req, res, 200, {
  status: "completed",
  totals: { created, updated, skipped, failed },
  results,
});
```

### Task 2: Frontend sync mutation and admin UI

**Files:**

- Modify: `src/features/domains/draws/hooks.ts`
- Modify: `src/pages/draws/DrawsSyncPage.tsx`

- [ ] **Step 1: Add a new hook that calls `/api/draws/sync-current`**

```ts
export function useTriggerCurrentSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const resp = await fetch("/api/draws/sync-current", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji");
      return json;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "results"] });
      qc.invalidateQueries({ queryKey: ["draws", "statistics"] });
    },
  });
}
```

- [ ] **Step 2: Add a primary button for current sync in the admin sync page**

```tsx
<button onClick={handleCurrentSync} disabled={currentSync.isPending}>
  Synchronizuj aktualne wyniki
</button>
```

- [ ] **Step 3: Render a compact summary card with totals and per-game results**

```tsx
{
  currentSyncResult && (
    <div>
      <div>Nowe rekordy: {currentSyncResult.totals.created}</div>
      <div>Pominięte: {currentSyncResult.totals.skipped}</div>
    </div>
  );
}
```

### Task 3: Verification

**Files:**

- Add: `src/test/features/domains/draws/hooks.test.tsx`

- [ ] **Step 1: Write a hook test that asserts `/api/draws/sync-current` is called**

```tsx
expect(fetchMock).toHaveBeenCalledWith("/api/draws/sync-current", expect.objectContaining({ method: "POST" }));
```

- [ ] **Step 2: Run `npm run test` and confirm the new hook test passes**

Run: `npm run test -- src/test/features/domains/draws/hooks.test.tsx`
Expected: PASS

- [ ] **Step 3: Run `npm run build` and confirm the new UI bundle builds**

Run: `npm run build`
Expected: exit 0
