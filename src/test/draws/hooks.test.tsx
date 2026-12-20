// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as draws from "@/features/domains/draws/hooks";

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient("https://example.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return {
    supabase: {
      from: supabase.from.bind(supabase),
      auth: {
        getUser: async () => ({ data: { user: { id: "own" } } }),
        getSession: async () => ({ data: { session: { access_token: "test" } } }),
      },
    },
  };
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function useSharedData() {
  return [
    draws.useDrawGames(),
    draws.useDrawGameInfos(),
    draws.useDrawSchedules(),
    draws.useDrawCatalog(),
    draws.useDrawLocations(),
    draws.useDrawJackpotSnapshots(),
    draws.useDrawHighestWins(),
    draws.useDrawResults("game"),
    draws.useDrawLatestResults("game"),
    draws.useDrawStatistics("game"),
  ];
}

describe("Dane współdzielone losowań", () => {
  it("zapisuje sample_size po wygenerowaniu statystycznym", async () => {
    const request = vi.fn(async (_url: unknown, _options?: RequestInit) => Response.json({ id: "set-1" }));
    vi.stubGlobal("fetch", request);
    const { wrapper } = setup();
    const { result } = renderHook(draws.useGenerateSet, { wrapper });
    await result.current.mutateAsync({
      game_id: "game",
      mode: "hot",
      sample_size: 73,
      numbers: { main: [1, 2], special: [] },
    });
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({ filters_json: { sample_size: 73 } });
  });
  it.each([draws.useDeleteJournalEntry, draws.useDeleteUserTransaction])(
    "odrzuca usunięcie bez potwierdzenia rekordu: %s",
    async (hook) => {
      vi.stubGlobal("fetch", async () => Response.json([]));
      const { wrapper } = setup();
      const { result } = renderHook(hook, { wrapper });
      await expect(result.current.mutateAsync("missing")).rejects.toBeTruthy();
    },
  );
  it("nie ponawia świeżych zapytań przy powrocie na stronę", async () => {
    const request = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", request);
    const { wrapper } = setup();
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    const first = renderHook(useSharedData, { wrapper });
    await waitFor(() => expect(first.result.current.every((q) => q.isSuccess)).toBe(true));
    expect(request).toHaveBeenCalledTimes(10);
    first.unmount();
    request.mockClear();
    clock.mockReturnValue(now + 30_000);
    const second = renderHook(useSharedData, { wrapper });
    expect(second.result.current.every((q) => q.isSuccess && !q.isFetching)).toBe(true);
    expect(request).not.toHaveBeenCalled();
    second.unmount();
    clock.mockReturnValue(now + 90_000);
    const third = renderHook(useSharedData, { wrapper });
    await waitFor(() => expect(third.result.current.every((q) => !q.isFetching)).toBe(true));
    expect(request).toHaveBeenCalledTimes(6);
  });

  it("pomija surowe dane i logi, zachowując liczby i stopnie wygranych", async () => {
    const urls: URL[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      urls.push(new URL(input));
      return Response.json([]);
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => [...useSharedData(), draws.useDrawSyncJobs(), draws.useDrawImports()], {
      wrapper,
    });
    await waitFor(() => expect(result.current.every((q) => q.isSuccess)).toBe(true));
    const results = urls.filter((url) => /\/(qualified_draw_results|draw_results)$/.test(url.pathname));
    expect(results.every((url) => url.pathname.endsWith("/qualified_draw_results"))).toBe(true);
    expect(results).toHaveLength(2);
    for (const url of urls) {
      if (/\/(draw_games|draw_game_schedules)$/.test(url.pathname)) continue;
      const columns = url.searchParams.get("select")!;
      expect(columns).not.toMatch(/\*|raw_payload|logs_json|mapping_json|summary_json/);
      if (results.includes(url)) {
        expect(columns).toContain("main_numbers,special_numbers");
        expect(columns).toMatch(/draw_result_tiers\([^)]*prize_amount/);
      }
    }
  });

  it("nie pobiera nieużywanego zestawu ostatnich wyników przed wybraniem gry", async () => {
    const request = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", request);
    const { wrapper } = setup();
    const { result } = renderHook(() => draws.useDrawLatestResults(null), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(request).not.toHaveBeenCalled();
  });
});

it("zapisuje subskrypcję atomowo, weryfikuje zapisany wiersz i nie potwierdza pustej odpowiedzi", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    requests.push(`${init.method}:${url.searchParams.get("on_conflict")}`);
    return Response.json(null);
  });
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useToggleDrawSubscription(), { wrapper });
  await act(async () => {
    await expect(result.current.mutateAsync({ game_id: "game", notify_new_results: true })).rejects.toBeTruthy();
  });
  expect(requests).toEqual(["POST:user_id,game_id"]);
});

const resultKeys = ["results", "latest_results", "statistics", "gaps"];

function seed(client: QueryClient, keys: string[]) {
  for (const key of [...keys, "journal", "games"]) client.setQueryData(["draws", key, "game", 10], []);
  return () => {
    const stale = (key: string) => client.getQueryState(["draws", key, "game", 10])?.isInvalidated;
    expect(keys.filter((key) => !stale(key))).toEqual([]);
    expect(stale("journal")).toBe(false);
    expect(stale("games")).toBe(false);
  };
}

describe("Odświeżanie pamięci podręcznej", () => {
  it("odświeża wyniki także przy częściowym niepowodzeniu zwróconym przez HTTP 200", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ status: "failed", totals: { created: 1, failed: 1 } }));
    const { client, wrapper } = setup();
    const verify = seed(client, ["sync_jobs", ...resultKeys]);
    const { result } = renderHook(draws.useTriggerCurrentSync, { wrapper });
    await act(async () => {
      await result.current.mutateAsync({});
    });
    verify();
  });

  it.each([
    ["useTriggerSync", resultKeys],
    ["useTriggerCurrentSync", resultKeys],
    ["useTriggerPrizeSync", ["results", "latest_results"]],
    ["useTriggerJackpotSync", ["jackpots", "game_infos"]],
    ["useTriggerHighestWinsSync", ["highest_wins"]],
  ] as const)("%s odświeża także po błędzie zapisu częściowego", async (name, keys) => {
    const useSync = draws[name];
    vi.stubGlobal("fetch", async () => Response.json({ error: "partial" }, { status: 500 }));
    const { client, wrapper } = setup();
    const verify = seed(client, ["sync_jobs", ...keys]);
    const { result } = renderHook(() => useSync(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ game_id: "game", date_from: "2026-01-01" })).rejects.toThrow("partial");
    });
    verify();
  });

  it("odświeża historię importów i zależne dane po imporcie", async () => {
    const { client } = setup();
    const verify = seed(client, ["imports", ...resultKeys]);
    await draws.invalidateDrawImport(client);
    verify();
  });
});

it("wyszukuje wspólny numer po indeksie gier i oddziela zapytania w pamięci podręcznej", async () => {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    urls.push(new URL(input));
    return Response.json([]);
  });
  const { wrapper } = setup();
  const { result, rerender } = renderHook(
    (drawNumber) => draws.useDrawResults(null, 21, 0, null, null, true, { drawNumber, gameIds: ["a", "b"] }),
    { wrapper, initialProps: 5064 },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  rerender(5186);
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(urls.map((url) => url.searchParams.get("draw_system_id"))).toEqual(["eq.5064", "eq.5186"]);
  expect(urls[0].searchParams.get("game_id")).toBe("in.(a,b)");
  expect(urls[0].searchParams.get("limit")).toBe("21");
});

it("pobiera pełny dziennik nawet przy limicie odpowiedzi mniejszym od strony", async () => {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const u = new URL(url);
    urls.push(u);
    const i = Number(u.searchParams.get("offset"));
    return Response.json([{ id: i }], { headers: { "Content-Range": i + "-" + i + "/2" } });
  });
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useUserJournal("game", "checked"), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual([{ id: 0 }, { id: 1 }]));
  expect(urls).toHaveLength(2);
  expect(urls[1].searchParams.get("status")).toBe("eq.checked");
  expect(urls[1].searchParams.get("game_id")).toBe("eq.game");
});

it("pobiera dalszą stronę transakcji przy limicie PostgREST poniżej rozmiaru strony", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const u = new URL(url);
    const i = Number(u.searchParams.get("offset"));
    return Response.json([{ id: i }], { headers: { "Content-Range": `${i}-${i}/103` } });
  });
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useUserTransactions(10, 100), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual({ rows: [{ id: 100 }, { id: 101 }, { id: 102 }], total: 103 });
});

it("zachowuje jawne zera kwot w zapytaniu zapisu gry", async () => {
  const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ id: "j" }));
  vi.stubGlobal("fetch", request);
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useCreateJournalEntry(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({ game_id: "game", main_numbers: [2], title: "T", cost: 0, win_amount: 0 });
  });
  expect(JSON.parse(String(request.mock.calls[0][1].body))).toMatchObject({ cost: 0, win_amount: 0 });
});

it("pobiera jedno losowanie na grę i pomija metadane oraz niezweryfikowane kwoty", async () => {
  const urls: URL[] = [];
  const draw_result_tiers = ["1", "drawSystemId", "degree", "countWinners", "prizesValues"].map((tier_code) => ({
    tier_code,
  }));
  vi.stubGlobal("fetch", async (input: string) => {
    urls.push(new URL(input));
    return Response.json([
      { name: "Eurojackpot", draw_results: [{ id: "a", draw_result_tiers }] },
      { name: "Keno", draw_results: [{ id: "b", draw_result_reviews: { reason: "identity" }, draw_result_tiers }] },
      { name: "Lotto", draw_results: [] },
    ]);
  });
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useLatestDrawPerGame(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(urls).toHaveLength(1);
  expect(urls[0].pathname).toMatch(/\/draw_games$/);
  expect(urls[0].searchParams.get("draw_results.limit")).toBe("1");
  expect(urls[0].searchParams.get("draw_results.order")).toBe("draw_date.desc,id.desc");
  expect(urls[0].searchParams.get("select")).not.toContain("raw_payload");
  expect(result.current.data?.data).toMatchObject([
    { id: "a", draw_games: { name: "Eurojackpot" }, draw_result_tiers: [{ tier_code: "1" }] },
    { id: "b", draw_result_tiers: [] },
  ]);
});

it("pobiera wyniki dla widocznych gier, bez osobnego zapytania dla każdego kuponu", async () => {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    urls.push(new URL(input));
    return Response.json([]);
  });
  const { wrapper, client } = setup();
  const { result, rerender } = renderHook((ids: string[]) => draws.useTicketDraws(ids), {
    wrapper,
    initialProps: [] as string[],
  });
  expect(urls).toHaveLength(0);
  rerender(["b", "a", "b"]);
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(urls).toHaveLength(1);
  expect(urls[0].searchParams.get("id")).toBe("in.(a,b)");
  expect(urls[0].searchParams.get("draw_results.limit")).toBe("7");
  expect(urls[0].searchParams.get("draw_results.draw_date")).toBe("lte.now");
  expect(urls[0].searchParams.get("select")).not.toMatch(/raw_payload|winners_count|user_id/);
  expect(urls[0].searchParams.get("select")).toContain("draw_result_tiers(tier_code,prize_amount,currency)");
  expect(urls[0].searchParams.get("draw_results.draw_result_tiers.prize_amount")).toBe("gt.0");
  await act(async () => {
    await draws.invalidateDrawImport(client);
  });
  expect(urls).toHaveLength(2);
});

it("ustawia próg i czas serwera razem, a po wyłączeniu czyści oba pola", async () => {
  const bodies: unknown[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    expect(new URL(input).searchParams.get("id")).toBe("eq.set-1");
    expect(init.method).toBe("PATCH");
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({ id: "set-1" });
  });
  const { wrapper } = setup();
  const { result } = renderHook(() => draws.useSetTicketAlert(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({ id: "set-1", minHits: 2 });
    await result.current.mutateAsync({ id: "set-1", minHits: 0 });
  });
  expect(bodies).toEqual([
    { notify_min_hits: 2, notify_from: "now" },
    { notify_min_hits: null, notify_from: null },
  ]);
});

it("pobiera wszystkie strony własnych kuponów i jeden wspólny zbiór wyników bez stawek", async () => {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const u = new URL(input);
    urls.push(u);
    if (u.pathname.endsWith("/draw_games")) return Response.json([{ id: "a" }, { id: "b" }]);
    const start = Number(u.searchParams.get("offset"));
    const count = start === 0 ? 500 : 1;
    return Response.json(
      Array.from({ length: count }, (_, i) => ({ id: "ticket-" + (start + i), game_id: start ? "b" : "a" })),
      { headers: { "content-range": start + "-" + (start + count - 1) + "/501" } },
    );
  });
  const result = await draws.fetchTicketComparison("own", new AbortController().signal);
  expect(result.tickets).toHaveLength(501);
  expect(urls).toHaveLength(3);
  for (const u of urls.slice(0, 2)) {
    expect(u.searchParams.get("user_id")).toBe("eq.own");
    expect(u.searchParams.get("order")).toBe("created_at.desc,id.desc");
    expect(u.searchParams.get("select")).toBe("id,game_id,created_at,main_numbers,special_numbers");
  }
  const q = urls[2].searchParams;
  expect(q.get("id")).toBe("in.(a,b)");
  expect(q.get("draw_results.limit")).toBe("100");
  expect(q.get("draw_results.draw_date")).toBe("lte.now");
  expect(q.get("draw_results.order")).toBe("draw_date.desc,id.desc");
  expect(q.get("select")).not.toMatch(/raw_payload|tiers|user_id/);
});

it.each(["duplicate", "changed", "empty"])("odrzuca niekompletną listę kuponów (%s)", async (problem) => {
  let i = 0;
  vi.stubGlobal("fetch", async () => {
    i++;
    return Response.json(i === 2 && problem === "empty" ? [] : [{ id: problem === "duplicate" ? "a" : String(i) }], {
      headers: { "content-range": "0-0/" + (problem === "changed" && i === 2 ? 3 : 2) },
    });
  });
  await expect(draws.fetchTicketComparison("own", new AbortController().signal)).rejects.toThrow(/kuponów/);
  expect(i).toBe(2);
});
