# Draws Core OpenAPI Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rozszerzyć `draws` do pełnej obsługi 10 gier liczbowych LOTTO OpenAPI oraz dodać bezpieczny sync wyników, wygranych, jackpotów i największych wygranych wraz z odświeżeniem głównych ekranów użytkownika i admina.

**Architecture:** Zachowujemy obecny podział: odczyt danych referencyjnych dalej może iść przez Supabase + RLS, a wszystkie mutacje i synchronizacje przechodzą przez backend Node API w `server/domains/draws/router.ts`. Dane wyników pozostają w istniejących tabelach `draw_*`, a nowe informacje o grach, jackpotach i największych wygranych dostają osobne, neutralne tabele, aby nie przeciążać `draw_results` i nie mieszać różnych kształtów payloadów OpenAPI.

**Tech Stack:** TypeScript, React, React Router, TanStack Query, Supabase, Node API, Vitest, SQL migrations.

---

## Scope Note

Zaakceptowana specyfikacja obejmuje kilka niezależnych podsystemów. Ten plan realizuje tylko **Etap 1: rdzeń gier liczbowych**. Po wdrożeniu tego planu trzeba przygotować kolejne plany dla:

- katalogów `zdrapki / gierki / Ekspres Losy`,
- lokalizacji `punkty / oddziały`,
- `Analytics Lab` ponad bazowymi statystykami.

## File Structure

### Backend i schema

- Create: `supabase/migrations/20260626200000_draws_openapi_phase1_core.sql`
  - nowe neutralne tabele dla metadanych gier, historii jackpotów i największych wygranych,
  - seed 5 brakujących gier liczbowych i harmonogramów,
  - indeksy i RLS.
- Modify: `server/domains/draws/lotto-openapi.ts`
  - pełne mapowanie 10 gier,
  - fetchery `/info`, `/info/game-jackpot`, `/highest-wins`,
  - dedykowane fetchery prizes dla `EuroJackpot`, `MultiMulti`, `Keno`, `Szybkie600`.
- Modify: `server/domains/draws/router.ts`
  - sync helpery dla core data sets,
  - endpointy `sync-history`, `sync-prizes`, `sync-jackpots`, `sync-highest-wins`.

### Frontend domain layer

- Modify: `src/features/domains/draws/types.ts`
  - nowe typy `DrawGameInfo`, `DrawJackpotSnapshot`, `DrawHighestWin`.
- Modify: `src/features/domains/draws/hooks.ts`
  - hooki odczytu dla nowych tabel,
  - mutacje do nowych endpointów sync.
- Modify: `src/test/features/domains/draws/hooks.test.tsx`
  - testy mutacji sync i nowych hooków.

### User UI

- Modify: `src/pages/draws/DrawsGamesPage.tsx`
- Modify: `src/pages/draws/DrawsGameDetailsPage.tsx`
- Modify: `src/pages/draws/DrawsDashboardPage.tsx`
- Modify: `src/pages/draws/DrawsWinningsPage.tsx`
- Modify: `src/pages/draws/DrawsStatisticsPage.tsx`
- Modify tests:
  - `src/test/pages/draws/DrawsGamesPage.test.tsx`
  - `src/test/pages/draws/DrawsGameDetailsPage.test.tsx`
  - `src/test/pages/draws/DrawsWinningsPage.test.tsx`

### Admin UI

- Modify: `src/pages/draws/DrawsSyncPage.tsx`
- Modify: `src/pages/admin/draws/DrawsSettingsPage.tsx`
- Create: `src/test/pages/draws/DrawsSyncPage.test.tsx`
- Create: `src/test/pages/admin/draws/DrawsSettingsPage.test.tsx`

### Backend tests

- Modify: `src/test/draws/lotto-openapi.test.ts`
- Create: `src/test/server/drawsOpenApiSync.test.ts`

---

### Task 1: Add schema for core OpenAPI metadata and seed all 10 games

**Files:**

- Create: `supabase/migrations/20260626200000_draws_openapi_phase1_core.sql`
- Modify: `src/features/domains/draws/types.ts`

- [ ] **Step 1: Create the migration file with new tables and missing game seeds**

```sql
begin;

create table if not exists public.draw_game_infos (
  game_id uuid primary key references public.draw_games(id) on delete cascade,
  external_game_type text not null,
  coupon_price_text text,
  draws_label text,
  next_draw_at timestamptz,
  closest_prize_value numeric(14, 2),
  closest_prize_pool_type text,
  play_site_path text,
  raw_payload jsonb not null default '{}',
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.draw_jackpot_snapshots (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete cascade,
  snapshot_at timestamptz not null,
  next_draw_at timestamptz,
  jackpot_value numeric(14, 2),
  jackpot_plus_value numeric(14, 2),
  source_ref text,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint draw_jackpot_snapshots_unique unique (game_id, snapshot_at)
);

create table if not exists public.draw_highest_wins (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.draw_games(id) on delete set null,
  external_game_type text not null,
  win_date_utc timestamptz,
  amount_fixed numeric(14, 2),
  bonus numeric(14, 2),
  place text,
  address text,
  rank text,
  source_ref text not null,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint draw_highest_wins_source_ref_unique unique (source_ref)
);

insert into public.draw_games (key, name, main_numbers_count, main_numbers_min, main_numbers_max, special_numbers_count, special_numbers_min, special_numbers_max, timezone, rules_summary, ui_order)
values
  ('lotto_plus', 'Lotto Plus', 6, 1, 49, 0, null, null, 'Europe/Warsaw', 'Dodatkowa gra do Lotto z osobną pulą wygranych.', 3),
  ('ekstra_premia', 'Ekstra Premia', 5, 1, 35, 1, 1, 4, 'Europe/Warsaw', 'Dodatek do Ekstra Pensja z odrębną tabelą nagród.', 6),
  ('kaskada', 'Kaskada', 12, 1, 24, 0, null, null, 'Europe/Warsaw', 'Dwa losowania dziennie, zestawy 12 z 24.', 7),
  ('keno', 'Keno', 10, 1, 70, 0, null, null, 'Europe/Warsaw', 'Szybka gra z częstymi losowaniami.', 8),
  ('szybkie_600', 'Szybkie 600', 6, 1, 32, 0, null, null, 'Europe/Warsaw', 'Szybka gra z odrębną strukturą wygranych.', 9)
on conflict (key) do nothing;

commit;
```

- [ ] **Step 2: Add the new frontend types for schema consumers**

```ts
export interface DrawGameInfo {
  game_id: string;
  external_game_type: string;
  coupon_price_text: string | null;
  draws_label: string | null;
  next_draw_at: string | null;
  closest_prize_value: number | null;
  closest_prize_pool_type: string | null;
  play_site_path: string | null;
  raw_payload: Record<string, unknown>;
  synced_at: string | null;
}

export interface DrawJackpotSnapshot {
  id: string;
  game_id: string;
  snapshot_at: string;
  next_draw_at: string | null;
  jackpot_value: number | null;
  jackpot_plus_value: number | null;
  source_ref: string | null;
  raw_payload: Record<string, unknown>;
}

export interface DrawHighestWin {
  id: string;
  game_id: string | null;
  external_game_type: string;
  win_date_utc: string | null;
  amount_fixed: number | null;
  bonus: number | null;
  place: string | null;
  address: string | null;
  rank: string | null;
  source_ref: string;
  raw_payload: Record<string, unknown>;
}
```

- [ ] **Step 3: Apply the migration against the local stack**

Run: `deploy/scripts/apply-migrations.sh`
Expected: script exits `0` and applies `20260626200000_draws_openapi_phase1_core.sql`

---

### Task 2: Expand the OpenAPI adapter to all 10 games and all core fetchers

**Files:**

- Modify: `server/domains/draws/lotto-openapi.ts`
- Modify: `src/test/draws/lotto-openapi.test.ts`

- [ ] **Step 1: Add failing tests for new mappings and URLs**

```ts
it("maps all supported draw keys to LOTTO OpenAPI game types", () => {
  expect(getLottoApiGameType("lotto_plus")).toBe("LottoPlus");
  expect(getLottoApiGameType("ekstra_premia")).toBe("EkstraPremia");
  expect(getLottoApiGameType("kaskada")).toBe("Kaskada");
  expect(getLottoApiGameType("keno")).toBe("Keno");
  expect(getLottoApiGameType("szybkie_600")).toBe("Szybkie600");
});

it("builds jackpot and highest wins URLs", () => {
  expect(buildLottoGameJackpotUrl("https://developers.lotto.pl", "Lotto")).toContain(
    "/api/open/v1/lotteries/info/game-jackpot",
  );
  expect(buildLottoHighestWinsUrl("https://developers.lotto.pl", ["Lotto", "MiniLotto"])).toContain(
    "games=Lotto%2CMiniLotto",
  );
});
```

- [ ] **Step 2: Run adapter tests to verify they fail**

Run: `npm run test -- src/test/draws/lotto-openapi.test.ts`
Expected: FAIL with missing mapping or missing helper exports

- [ ] **Step 3: Implement the new adapter helpers and types**

```ts
export const LOTTO_API_GAME_TYPE_BY_DRAW_KEY: Record<string, LottoApiGameType> = {
  lotto: "Lotto",
  lotto_plus: "LottoPlus",
  eurojackpot: "EuroJackpot",
  mini_lotto: "MiniLotto",
  multi_multi: "MultiMulti",
  ekstra_pensja: "EkstraPensja",
  ekstra_premia: "EkstraPremia",
  kaskada: "Kaskada",
  keno: "Keno",
  szybkie_600: "Szybkie600",
};

export function buildLottoGameJackpotUrl(baseUrl: string, gameType: LottoApiGameType): string {
  const url = new URL(joinUrl(baseUrl, "/api/open/v1/lotteries/info/game-jackpot"));
  url.searchParams.set("gameType", gameType);
  return url.toString();
}

export function buildLottoHighestWinsUrl(baseUrl: string, games: LottoApiGameType[]): string {
  const url = new URL(joinUrl(baseUrl, "/api/open/v1/lotteries/highest-wins"));
  url.searchParams.set("games", games.join(","));
  url.searchParams.set("index", "1");
  url.searchParams.set("size", "50");
  url.searchParams.set("sort", "winDateUtc");
  url.searchParams.set("order", "DESC");
  return url.toString();
}

export async function fetchLottoGameInfo(params: { baseUrl: string; apiKey: string; gameType: LottoApiGameType }) {
  const url = new URL(joinUrl(params.baseUrl, "/api/open/v1/lotteries/info"));
  url.searchParams.set("gameType", params.gameType);
  return requestJsonWithRetry<LottoGameInfoResponse>(url.toString(), params.apiKey);
}

export async function fetchLottoGameJackpot(params: { baseUrl: string; apiKey: string; gameType: LottoApiGameType }) {
  return requestJsonWithRetry<LottoGameJackpotResponse>(
    buildLottoGameJackpotUrl(params.baseUrl, params.gameType),
    params.apiKey,
  );
}

export async function fetchLottoHighestWins(params: { baseUrl: string; apiKey: string; games: LottoApiGameType[] }) {
  return requestJsonWithRetry<LottoHighestWinsResponse>(
    buildLottoHighestWinsUrl(params.baseUrl, params.games),
    params.apiKey,
  );
}
```

- [ ] **Step 4: Add dedicated prize fetchers for special games**

```ts
export async function fetchLottoEurojackpotPrizes(params: { baseUrl: string; apiKey: string; drawSystemId: number }) {
  const url = joinUrl(params.baseUrl, `/api/open/v1/lotteries/draw-prizes/eurojackpot/${params.drawSystemId}`);
  return requestJsonWithRetry<LottoEurojackpotPrizeResponse>(url, params.apiKey);
}

export async function fetchLottoMultiMultiPrizes(params: { baseUrl: string; apiKey: string; drawSystemId: number }) {
  const url = joinUrl(params.baseUrl, `/api/open/v1/lotteries/draw-prizes/multimulti/${params.drawSystemId}`);
  return requestJsonWithRetry<LottoMultiMultiPrizeResponse[] | LottoMultiMultiPrizeResponse>(url, params.apiKey);
}
```

- [ ] **Step 5: Run adapter tests to verify they pass**

Run: `npm run test -- src/test/draws/lotto-openapi.test.ts`
Expected: PASS

---

### Task 3: Add backend sync flows for prizes, jackpots and highest wins

**Files:**

- Modify: `server/domains/draws/router.ts`
- Create: `src/test/server/drawsOpenApiSync.test.ts`

- [ ] **Step 1: Write failing backend tests for new sync routes**

```ts
it("requires draws.sync for /api/draws/sync-prizes", async () => {
  const req = createJsonRequest(
    "POST",
    "/api/draws/sync-prizes",
    { game_id: "game-1" },
    { authorization: "Bearer token" },
  );
  const res = createResponseRecorder();

  hasPermissionMock.mockResolvedValue(false);

  await handleDrawsApiRequest(req, res);

  expect(res.statusCode).toBe(403);
  expect(JSON.parse(res.body)).toMatchObject({ code: "forbidden" });
});

it("returns 200 with totals for /api/draws/sync-jackpots", async () => {
  const req = createJsonRequest("POST", "/api/draws/sync-jackpots", {}, { authorization: "Bearer token" });
  const res = createResponseRecorder();

  hasPermissionMock.mockResolvedValue(true);
  fetchLottoGameInfoMock.mockResolvedValue({ gameType: "Lotto", couponPrice: "3 zł za zakład" });
  fetchLottoGameJackpotMock.mockResolvedValue({ jackpotValue: 12000000, closestDraw: "2026-06-27T20:00:00Z" });

  await handleDrawsApiRequest(req, res);

  expect(res.statusCode).toBe(200);
  expect(JSON.parse(res.body)).toMatchObject({ status: "completed" });
});
```

- [ ] **Step 2: Run backend sync tests to verify they fail**

Run: `npm run test -- src/test/server/drawsOpenApiSync.test.ts`
Expected: FAIL with route not handled or helper not defined

- [ ] **Step 3: Extract prize sync into reusable helpers**

```ts
async function syncPrizeRowsForResult(params: {
  client: SupabaseClient;
  gameType: LottoApiGameType;
  drawResultId: string;
  drawSystemId: number;
  baseUrl: string;
  apiKey: string;
}) {
  const tiers = await fetchPrizePayloadForGameType(params);
  for (const tier of tiers) {
    await (params.client.from("draw_result_tiers") as any).upsert(tier, {
      onConflict: "draw_result_id,tier_code",
    });
  }
}
```

- [ ] **Step 4: Add route handlers for new core sync jobs**

```ts
if (req.method === "POST" && route === "/sync-prizes") {
  await assertDrawsPermission(serviceClient, userId, "draws.sync");
  await handleSyncPrizes(req, res, runtimeConfig, serviceClient, userId);
  return true;
}

if (req.method === "POST" && route === "/sync-jackpots") {
  await assertDrawsPermission(serviceClient, userId, "draws.sync");
  await handleSyncJackpots(req, res, runtimeConfig, serviceClient, userId);
  return true;
}

if (req.method === "POST" && route === "/sync-highest-wins") {
  await assertDrawsPermission(serviceClient, userId, "draws.sync");
  await handleSyncHighestWins(req, res, runtimeConfig, serviceClient, userId);
  return true;
}
```

- [ ] **Step 5: Persist game info and jackpot snapshots during sync**

```ts
await (client.from("draw_game_infos") as any).upsert({
  game_id: gameId,
  external_game_type: gameType,
  coupon_price_text: info.couponPrice ?? null,
  draws_label: info.draws ?? null,
  next_draw_at: info.nextDrawDate ?? null,
  closest_prize_value: info.closestPrizeValue ?? null,
  closest_prize_pool_type: info.closestPrizePoolType ?? null,
  play_site_path: nextDraw?.playSitePath ?? null,
  raw_payload: { info, nextDraw },
  synced_at: nowIso,
});
```

- [ ] **Step 6: Run backend sync tests to verify they pass**

Run: `npm run test -- src/test/server/drawsOpenApiSync.test.ts`
Expected: PASS

---

### Task 4: Add hooks and types for core OpenAPI read models and sync actions

**Files:**

- Modify: `src/features/domains/draws/types.ts`
- Modify: `src/features/domains/draws/hooks.ts`
- Modify: `src/test/features/domains/draws/hooks.test.tsx`

- [ ] **Step 1: Write failing hook tests for the new sync actions**

```tsx
it("posts to /api/draws/sync-prizes", async () => {
  const { result } = renderHook(() => useTriggerPrizeSync(), { wrapper: createWrapper() });
  await result.current.mutateAsync({ game_id: "game-1" });
  expect(fetchMock).toHaveBeenCalledWith("/api/draws/sync-prizes", expect.objectContaining({ method: "POST" }));
});
```

- [ ] **Step 2: Run hook tests to verify they fail**

Run: `npm run test -- src/test/features/domains/draws/hooks.test.tsx`
Expected: FAIL with missing exported hooks

- [ ] **Step 3: Add read hooks for game info, jackpots and highest wins**

```ts
export function useDrawGameInfos() {
  return useQuery({
    queryKey: ["draws", "game_infos"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("draw_game_infos" as any) as any).select("*");
      if (error) throw error;
      return data as DrawGameInfo[];
    },
  });
}

export function useDrawJackpotSnapshots(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "jackpots", gameId, limit],
    queryFn: async () => {
      let q = (supabase.from("draw_jackpot_snapshots" as any) as any)
        .select("*")
        .order("snapshot_at", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawJackpotSnapshot[];
    },
  });
}

export function useDrawHighestWins(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "highest_wins", gameId, limit],
    queryFn: async () => {
      let q = (supabase.from("draw_highest_wins" as any) as any)
        .select("*")
        .order("win_date_utc", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawHighestWin[];
    },
  });
}
```

- [ ] **Step 4: Add mutation hooks for the new sync endpoints**

```ts
export function useTriggerPrizeSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string; date_from?: string; date_to?: string }) => {
      const resp = await fetch("/api/draws/sync-prizes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji wygranych");
      return json;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "results"] }),
  });
}

export function useTriggerJackpotSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string }) => {
      const resp = await fetch("/api/draws/sync-jackpots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji kumulacji");
      return json;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "jackpots"] }),
  });
}

export function useTriggerHighestWinsSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string }) => {
      const resp = await fetch("/api/draws/sync-highest-wins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji największych wygranych");
      return json;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "highest_wins"] }),
  });
}
```

- [ ] **Step 5: Run hook tests to verify they pass**

Run: `npm run test -- src/test/features/domains/draws/hooks.test.tsx`
Expected: PASS

---

### Task 5: Refresh user-facing games, dashboard, details and winnings pages

**Files:**

- Modify: `src/pages/draws/DrawsGamesPage.tsx`
- Modify: `src/pages/draws/DrawsDashboardPage.tsx`
- Modify: `src/pages/draws/DrawsGameDetailsPage.tsx`
- Modify: `src/pages/draws/DrawsWinningsPage.tsx`
- Modify: `src/test/pages/draws/DrawsGamesPage.test.tsx`
- Modify: `src/test/pages/draws/DrawsGameDetailsPage.test.tsx`
- Modify: `src/test/pages/draws/DrawsWinningsPage.test.tsx`

- [ ] **Step 1: Write failing UI tests for next draw and jackpot metadata**

```tsx
it("renders coupon price and next draw label on game cards", () => {
  expect(screen.getByText("3 zł za zakład")).toBeInTheDocument();
  expect(screen.getByText(/Wtorki, czwartki i soboty/i)).toBeInTheDocument();
});

it("renders latest jackpot and highest win on the winnings page", () => {
  expect(screen.getByText(/Najwyższa wygrana/)).toBeInTheDocument();
  expect(screen.getByText(/12 000 000,00 zł/)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run page tests to verify they fail**

Run: `npm run test -- src/test/pages/draws/DrawsGamesPage.test.tsx src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsWinningsPage.test.tsx`
Expected: FAIL with missing UI content or missing hooks

- [ ] **Step 3: Enrich the pages with game info and jackpot read models**

```tsx
const { data: gameInfos } = useDrawGameInfos();
const infoByGameId = useMemo(() => new Map((gameInfos ?? []).map((item) => [item.game_id, item])), [gameInfos]);

// in the game card
<div className="text-xs text-muted-foreground">{info?.coupon_price_text ?? "Cena w przygotowaniu"}</div>
<div className="text-xs text-muted-foreground">{info?.draws_label ?? "Brak opisu harmonogramu"}</div>
```

- [ ] **Step 4: Show jackpot snapshots and highest wins on winnings/details pages**

```tsx
const { data: jackpots } = useDrawJackpotSnapshots(game?.id ?? null, 10);
const { data: highestWins } = useDrawHighestWins(game?.id ?? null, 10);

<div className="rounded-xl border p-4">
  <div className="text-xs uppercase tracking-widest text-muted-foreground">Aktualna kumulacja</div>
  <div className="mt-2 text-2xl font-semibold">{formatCurrency(jackpots?.[0]?.jackpot_value ?? null, "PLN")}</div>
</div>;
```

- [ ] **Step 5: Run page tests to verify they pass**

Run: `npm run test -- src/test/pages/draws/DrawsGamesPage.test.tsx src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsWinningsPage.test.tsx`
Expected: PASS

---

### Task 6: Upgrade statistics and admin operations UI for the new core syncs

**Files:**

- Modify: `src/pages/draws/DrawsStatisticsPage.tsx`
- Modify: `src/pages/draws/DrawsSyncPage.tsx`
- Modify: `src/pages/admin/draws/DrawsSettingsPage.tsx`
- Create: `src/test/pages/draws/DrawsSyncPage.test.tsx`
- Create: `src/test/pages/admin/draws/DrawsSettingsPage.test.tsx`

- [ ] **Step 1: Write failing UI tests for dataset-specific sync buttons and settings status**

```tsx
it("renders separate buttons for wyniki, wygrane, jackpoty and highest wins", () => {
  expect(screen.getByRole("button", { name: /Synchronizuj wygrane/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Synchronizuj kumulacje/i })).toBeInTheDocument();
});

it("renders settings cards describing OpenAPI coverage for 10 games", () => {
  expect(screen.getByText(/10 gier liczbowych/i)).toBeInTheDocument();
  expect(screen.getByText(/jackpoty i największe wygrane/i)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run admin/UI tests to verify they fail**

Run: `npm run test -- src/test/pages/draws/DrawsSyncPage.test.tsx src/test/pages/admin/draws/DrawsSettingsPage.test.tsx`
Expected: FAIL with missing buttons or content

- [ ] **Step 3: Add dataset-specific controls to the sync page**

```tsx
<button onClick={() => triggerPrizeSync.mutateAsync({ game_id: gameId ?? undefined })}>Synchronizuj wygrane</button>
<button onClick={() => triggerJackpotSync.mutateAsync({ game_id: gameId ?? undefined })}>Synchronizuj kumulacje</button>
<button onClick={() => triggerHighestWinsSync.mutateAsync({ game_id: gameId ?? undefined })}>Synchronizuj największe wygrane</button>
```

- [ ] **Step 4: Extend statistics/settings pages with source and coverage summaries**

```tsx
<div className="text-xs text-muted-foreground">
  Statystyki bazują na lokalnie znormalizowanych `draw_results` oraz metadanych zsynchronizowanych z LOTTO OpenAPI.
</div>

<p className="text-sm text-muted-foreground">
  Etap 1 obejmuje 10 gier liczbowych, wygrane, kumulacje i największe wygrane. Katalogi i lokalizacje są poza tym planem.
</p>
```

- [ ] **Step 5: Run admin/UI tests to verify they pass**

Run: `npm run test -- src/test/pages/draws/DrawsSyncPage.test.tsx src/test/pages/admin/draws/DrawsSettingsPage.test.tsx`
Expected: PASS

---

### Task 7: Verification

**Files:**

- None

- [ ] **Step 1: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 2: Run focused tests for adapter, backend, hooks and pages**

Run: `npm run test -- src/test/draws/lotto-openapi.test.ts src/test/server/drawsOpenApiSync.test.ts src/test/features/domains/draws/hooks.test.tsx src/test/pages/draws/DrawsGamesPage.test.tsx src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsWinningsPage.test.tsx src/test/pages/draws/DrawsSyncPage.test.tsx src/test/pages/admin/draws/DrawsSettingsPage.test.tsx`
Expected: PASS

- [ ] **Step 3: Run full build**

Run: `npm run build`
Expected: PASS
