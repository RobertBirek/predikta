import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeDrawsUser } from "../drawsAuthFixture";

const mockReadLimitedJsonBody = vi.fn();
const mockCreateClient = vi.fn();
const fetchResults = vi.fn();
const computeStats = vi.fn();
const writePrizes = vi.fn();
const fetchLottoGenericPrizesMock = vi.fn();
const fetchLottoGameInfoMock = vi.fn();
const fetchLottoGameJackpotMock = vi.fn();
const fetchLottoHighestWinsMock = vi.fn();
const fetchLottoMultiMultiPrizesMock = vi.fn();
const fetchLottoEurojackpotPrizesMock = vi.fn();
const fetchLottoKenoPrizesMock = vi.fn();
const fetchLottoSzybkie600PrizesMock = vi.fn();

vi.mock("../../../server/api/body", () => ({
  readLimitedJsonBody: (...args: unknown[]) => mockReadLimitedJsonBody(...args),
}));

vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: "seed_default",
      supabase_url: "https://example.supabase.co",
      anon_key: "anon-key",
      service_role_key: "service-role-key",
      schema_version: "1",
    });
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

vi.mock("../../../server/domains/draws/lotto-openapi", async () => {
  const actual = await vi.importActual<typeof import("../../../server/domains/draws/lotto-openapi")>(
    "../../../server/domains/draws/lotto-openapi",
  );

  return {
    ...actual,
    fetchLottoDrawResultsForDate: (...args: unknown[]) => fetchResults(...args),
    fetchLottoGenericPrizes: (...args: unknown[]) => fetchLottoGenericPrizesMock(...args),
    fetchLottoGameInfo: (...args: unknown[]) => fetchLottoGameInfoMock(...args),
    fetchLottoGameJackpot: (...args: unknown[]) => fetchLottoGameJackpotMock(...args),
    fetchLottoHighestWins: (...args: unknown[]) => fetchLottoHighestWinsMock(...args),
    fetchLottoMultiMultiPrizes: (...args: unknown[]) => fetchLottoMultiMultiPrizesMock(...args),
    fetchLottoEurojackpotPrizes: (...args: unknown[]) => fetchLottoEurojackpotPrizesMock(...args),
    fetchLottoSzybkie600Prizes: (...args: unknown[]) => fetchLottoSzybkie600PrizesMock(...args),
    fetchLottoKenoPrizes: (...args: unknown[]) => fetchLottoKenoPrizesMock(...args),
  };
});

import { handleDrawsApiRequest } from "../../../server/domains/draws/router";

type DrawGame = { id: string; key: string; name: string; is_active?: boolean; ui_order?: number };
type DrawResult = {
  draw_result_reviews?: { reason: string };
  id: string;
  game_id: string;
  draw_system_id: number;
  draw_date: string;
  updated_at?: string;
};
type MockState = {
  lostJob?: boolean;
  snapshot?: { computed_at: string; total_draws: number; date_to: string };
  imports: Array<Record<string, unknown>>;
  games: DrawGame[];
  results: DrawResult[];
  tiers: Array<Record<string, unknown>>;
  gameInfos: Array<Record<string, unknown>>;
  jackpots: Array<Record<string, unknown>>;
  highestWins: Array<Record<string, unknown>>;
  syncJobs: Array<Record<string, unknown>>;
  failTables?: Partial<
    Record<
      "draw_results" | "draw_result_tiers" | "draw_game_infos" | "draw_jackpot_snapshots" | "draw_highest_wins",
      string
    >
  >;
};

function createJsonRequest(
  method: string,
  url: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): IncomingMessage {
  return {
    method,
    url,
    headers: {
      origin: "https://example.app",
      ...headers,
    },
    socket: { remoteAddress: "127.0.0.1" },
    body,
  } as unknown as IncomingMessage;
}

function createResponseRecorder() {
  let body = "";
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === "string" ? value : value ? value.toString("utf8") : "";
      return undefined;
    }),
  } as unknown as ServerResponse;

  return { res, getBody: () => body };
}

function createThenableResult<T>(execute: () => Promise<T>) {
  return {
    then: (onFulfilled: (value: T) => unknown, onRejected?: (reason: unknown) => unknown) =>
      execute().then(onFulfilled, onRejected),
  };
}

function createServiceClient(state: MockState, hasPermission: boolean) {
  const rpc = vi.fn(async (fn: string) => {
    if (fn === "has_permission") {
      return { data: hasPermission, error: null };
    }

    if (fn === "compute_draw_statistics") {
      return computeStats(state.syncJobs.at(-1)?.status ?? state.imports.at(-1)?.status);
    }

    throw new Error(`Unexpected rpc: ${fn}`);
  });

  const from = vi.fn((table: string) => {
    if (table === "generated_sets" || table === "user_draw_journal") {
      const query = {
        insert: (data: unknown) => ({ select: () => ({ single: async () => ({ data, error: null }) }) }),
        select: () => query,
        eq: () => query,
        gt: () => query,
        lt: () => query,
        order: () => query,
        limit: () => query,
        abortSignal: () => query,
        throwOnError: async () => ({ data: [] }),
      };
      return query;
    }
    if (table === "draw_games") {
      const queryState: { id?: string; activeOnly?: boolean } = {};
      const execList = async () => ({
        data: state.games.filter((game) => (queryState.activeOnly ? game.is_active !== false : true)),
        error: null,
      });

      const query = {
        eq: vi.fn((column: string, value: unknown) => {
          if (column === "id") queryState.id = String(value);
          if (column === "is_active") queryState.activeOnly = Boolean(value);
          return query;
        }),
        order: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({
          data: state.games.find((game) => game.id === queryState.id) ?? null,
          error: null,
        })),
        then: (
          onFulfilled: (value: { data: DrawGame[]; error: null }) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => execList().then(onFulfilled, onRejected),
      };

      return {
        select: vi.fn(() => query),
      };
    }

    if (table === "draw_stats_snapshots") {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: async () => ({ data: state.snapshot ?? null, error: null }),
      };
      return query;
    }

    if (table === "draw_results" || table === "qualified_draw_results") {
      const queryState: { gameId?: string; systemId?: number; dateFrom?: string; dateTo?: string; order?: string } = {};
      let start = 0,
        end: number | undefined;
      const execList = async () => ({
        data: state.results
          .filter((result) => {
            if (queryState.gameId && result.game_id !== queryState.gameId) return false;
            if (queryState.systemId && result.draw_system_id !== queryState.systemId) return false;
            if (queryState.dateFrom && result.draw_date < queryState.dateFrom) return false;
            if (queryState.dateTo && result.draw_date >= queryState.dateTo) return false;
            return true;
          })
          .slice(start, end)
          .map((r) => ({ ...r, draw_result_tiers: state.tiers.filter((t) => t.draw_result_id === r.id) })),
        error: null,
      });

      const query = {
        eq: vi.fn((column: string, value: unknown) => {
          if (column === "game_id") queryState.gameId = String(value);
          if (column === "draw_system_id") queryState.systemId = Number(value);
          return query;
        }),
        gte: vi.fn((column: string, value: unknown) => {
          if (column === "draw_date") queryState.dateFrom = String(value);
          return query;
        }),
        range: (from: number, to: number) => {
          start = from;
          end = to + 1;
          return query;
        },
        lt: vi.fn((column: string, value: unknown) => {
          if (column === "draw_date") queryState.dateTo = String(value);
          return query;
        }),
        ...createThenableResult(execList),
        order: (column: string) => {
          queryState.order = column;
          return query;
        },
        limit: () => query,
        maybeSingle: async () => {
          const { data } = await execList();
          const key = queryState.order === "updated_at" ? "updated_at" : "draw_date";
          data.sort((a, b) => (b[key] ?? "").localeCompare(a[key] ?? ""));
          return { data: data[0] ?? null, count: data.length, error: null };
        },
      };

      return {
        select: vi.fn(() => query),
        upsert: (payload: DrawResult, options?: { ignoreDuplicates?: boolean }) => {
          if (state.failTables?.draw_results)
            return {
              select: () => ({
                maybeSingle: async () => ({ data: null, error: { message: state.failTables?.draw_results } }),
              }),
            };
          const existing = state.results.find(
            (r) => r.game_id === payload.game_id && r.draw_system_id === payload.draw_system_id,
          );
          if (existing && options?.ignoreDuplicates)
            return { select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) };
          const row = {
            ...payload,
            id: existing?.id ?? "new-result-" + payload.draw_system_id,
            updated_at: new Date().toISOString(),
          };
          if (existing) Object.assign(existing, row);
          else state.results.push(row);
          return {
            error: null,
            select: () => ({
              single: async () => ({ data: row, error: null }),
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          };
        },
      };
    }

    if (table === "draw_result_tiers") {
      return {
        upsert: vi.fn(async (payload: Record<string, unknown>[]) => {
          writePrizes(payload);
          if (state.failTables?.draw_result_tiers) {
            return { data: null, error: { message: state.failTables.draw_result_tiers } };
          }
          for (const tier of payload) {
            const previous = state.tiers.find(
              (t) => t.draw_result_id === tier.draw_result_id && t.tier_code === tier.tier_code,
            );
            if (previous) Object.assign(previous, tier);
            else state.tiers.push({ winners_count: null, prize_amount: null, ...tier });
          }
          return { data: payload, error: null };
        }),
      };
    }

    if (table === "draw_game_infos") {
      return {
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          if (state.failTables?.draw_game_infos) {
            return { data: null, error: { message: state.failTables.draw_game_infos } };
          }
          state.gameInfos.push(payload);
          return { data: payload, error: null };
        }),
      };
    }

    if (table === "draw_jackpot_snapshots") {
      return {
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          if (state.failTables?.draw_jackpot_snapshots) {
            return { data: null, error: { message: state.failTables.draw_jackpot_snapshots } };
          }
          state.jackpots.push(payload);
          return { data: payload, error: null };
        }),
      };
    }

    if (table === "draw_highest_wins") {
      return {
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          if (state.failTables?.draw_highest_wins) {
            return { data: null, error: { message: state.failTables.draw_highest_wins } };
          }
          state.highestWins.push(payload);
          return { data: payload, error: null };
        }),
      };
    }

    if (table === "draw_sync_jobs" || table === "draw_imports") {
      const jobs = table === "draw_imports" ? state.imports : state.syncJobs;
      const filters: Record<string, unknown> = {};
      let since = "";
      const query = {
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return query;
        },
        gte: (_key: string, value: string) => {
          since = value;
          return query;
        },
        limit: () => query,
        maybeSingle: async () => ({
          data:
            jobs.find(
              (job) =>
                Object.entries(filters).every(([key, value]) => job[key] === value) && String(job.finished_at) >= since,
            ) ?? null,
          error: null,
        }),
      };
      return {
        select: () => query,
        insert: vi.fn((payload: Record<string, unknown>) => {
          const row = { id: `sync-job-${jobs.length + 1}`, ...payload };
          jobs.push(row);

          return {
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { id: row.id }, error: null })),
            })),
          };
        }),
        update: vi.fn((payload: Record<string, unknown>) => ({
          eq: (column: string, value: unknown) => {
            const job = jobs.find((row) => row[column] === value);
            if (table === "draw_imports" && job) Object.assign(job, payload);
            return {
              data: null,
              error: null,
              eq: (key: string, match: unknown) => {
                if (job && state.lostJob) job.status = "failed";
                const matched = job && job[key] === match;
                if (matched) Object.assign(job, payload);
                return {
                  data: null,
                  error: null,
                  select: () => ({
                    single: async () =>
                      matched ? { data: { id: job.id }, error: null } : { data: null, error: { message: "no rows" } },
                  }),
                };
              },
            };
          },
        })),
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  });

  return { rpc, from };
}

describe("draws OpenAPI sync routes", () => {
  let state: MockState;

  beforeEach(() => {
    vi.clearAllMocks();
    computeStats.mockResolvedValue({ data: "snapshot-id", error: null });
    fetchResults.mockResolvedValue([]);
    process.env.LOTTO_API_KEY = "test-lotto-key";
    process.env.LOTTO_API_BASE_URL = "https://developers.lotto.pl";

    // Daty dynamiczne względem `new Date()`, żeby wyniki zawsze mieściły się
    // w domyślnym oknie syncu (30 dni wstecz) — inaczej test rotuje się w czasie.
    const nowMs = Date.now();
    const twoDaysAgoIso = new Date(nowMs - 2 * 86_400_000).toISOString();
    const yesterdayIso = new Date(nowMs - 86_400_000).toISOString();

    state = {
      imports: [],
      games: [
        { id: "game-1", key: "lotto", name: "Lotto", is_active: true, ui_order: 1 },
        { id: "game-2", key: "mini_lotto", name: "Mini Lotto", is_active: true, ui_order: 2 },
      ],
      results: [
        { id: "result-1", game_id: "game-1", draw_system_id: 101, draw_date: twoDaysAgoIso },
        { id: "result-2", game_id: "game-1", draw_system_id: 102, draw_date: yesterdayIso },
      ],
      tiers: [],
      gameInfos: [],
      jackpots: [],
      highestWins: [],
      syncJobs: [],
      failTables: {},
    };

    mockReadLimitedJsonBody.mockImplementation(
      async (req: IncomingMessage & { body?: Record<string, unknown> }) => req.body ?? {},
    );

    const authClient = activeDrawsUser("user-1");

    const serviceClient = createServiceClient(state, true);

    mockCreateClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return serviceClient;
      throw new Error(`Unexpected key: ${key}`);
    });
  });

  it("przyjmuje poświadczenie harmonogramu tylko na endpoint synchronizacji we właściwym zakresie", async () => {
    const serviceClient = createServiceClient(state, true);
    const scope = "POST /api/draws/sync-current";
    mockCreateClient.mockImplementation((_url, key, options) => {
      if (key === "service-role-key") return serviceClient;
      return {
        rpc: async (name: string, args: { p_scope: string }) =>
          name === "get_scheduler_actor" &&
          args.p_scope === scope &&
          options.global.headers.Authorization === "Bearer job"
            ? { data: "user-1" }
            : { error: { code: "42501" } },
      };
    });
    for (const path of ["import", "sync-jackpots", "sync-current"]) {
      const req = createJsonRequest(
        "POST",
        `/api/draws/${path}`,
        { date_from: "2026-06-01", date_to: "2026-06-01" },
        { authorization: "Worker job" },
      );
      const { res } = createResponseRecorder();
      await handleDrawsApiRequest(req, res);
      expect(res.statusCode, path).toBe(path === "sync-current" ? 200 : 403);
    }
    expect(state.imports).toHaveLength(0);
    expect(state.syncJobs.length).toBeGreaterThan(0);
  });

  async function post(route: string, params = {}) {
    const req = createJsonRequest(
      "POST",
      `/api/draws/${route}`,
      {
        game_id: "game-1",
        date_from: "2026-06-01",
        date_to: "2026-06-01",
        ...params,
      },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();
    await handleDrawsApiRequest(req, res);
    return { http: res.statusCode, ...JSON.parse(getBody()) };
  }

  it("generuje liczbę typów, nie liczbę kul w losowaniu, i odrzuca fikcyjny tryb", async () => {
    Object.assign(state.games[0], {
      key: "keno",
      main_numbers_count: 20,
      main_numbers_min: 1,
      main_numbers_max: 70,
      special_numbers_count: 0,
    });
    const result = await post("generate", { mode: "anti-popular" });
    expect(result.http).toBe(201);
    expect(result.set.main_numbers).toHaveLength(10);
    expect(Math.min(...result.set.main_numbers)).toBeGreaterThan(31);
    expect((await post("generate", { mode: "fake" })).http).toBe(400);
  });
  it("waliduje wpisy dziennika i zachowuje zerowe kwoty", async () => {
    Object.assign(state.games[0], {
      main_numbers_count: 6,
      main_numbers_min: 1,
      main_numbers_max: 49,
      special_numbers_count: 0,
    });
    const entry = { title: "Wpis", main_numbers: [1, 2, 3, 4, 5, 6], cost: 0, win_amount: 0 };
    for (const fields of [
      { main_numbers: [1, 1, 2, 3, 4, 5] },
      { cost: -2 },
      { win_amount: 1.002 },
      { status: "other" },
      { play_date: "2026-02-31" },
      { title: " " },
    ]) {
      expect((await post("journal", { ...entry, ...fields })).http).toBe(400);
    }
    expect(await post("journal", entry)).toMatchObject({
      http: 201,
      entry: { cost: 0, win_amount: 0, user_id: "user-1" },
    });
  });

  it("utrwala wielkość próby użytą do generacji w API", async () => {
    Object.assign(state.games[0], {
      main_numbers_count: 6,
      main_numbers_min: 1,
      main_numbers_max: 49,
      special_numbers_count: 0,
    });
    state.results.forEach((row) => Object.assign(row, { main_numbers: [1, 2, 3, 4, 5, 6] }));
    expect(await post("generate", { mode: "hot" })).toMatchObject({
      http: 201,
      set: { filters_json: { sample_size: 2 } },
    });
  });

  it.each([
    ["lotto", "Lotto", "LottoPlus", 7352, [9, 15, 17, 24, 42, 44], []],
    ["lotto_plus", "LottoPlus", "Lotto", 7353, [1, 2, 3, 4, 5, 6], []],
    ["ekstra_premia", "EkstraPremia", "EkstraPensja", 3660, [4, 17, 23, 30, 35], [2]],
    ["ekstra_pensja", "EkstraPensja", "EkstraPremia", 3674, [1, 2, 3, 4, 5], [1]],
  ] as const)(
    "isolates results and prizes for %s",
    async (key, gameType, other, drawSystemId, resultsJson, specialResults) => {
      state.games[0].key = key;
      state.results = [];
      fetchResults.mockResolvedValue([
        {
          drawSystemId,
          drawDate: "2026-06-01T20:00:00Z",
          results: [
            { gameType, resultsJson, specialResults },
            { gameType: other, resultsJson: [7, 8, 9, 10, 11, 12] },
          ],
        },
      ]);
      fetchLottoGenericPrizesMock.mockResolvedValue([
        { gameType, drawSystemId, prizes: { 1: { prize: 2, prizeValue: 10 } } },
        { gameType: other, drawSystemId, prizes: { 1: { prize: 8, prizeValue: 20 } } },
      ]);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", created: 1 });
      expect(state.results[0]).toMatchObject({ main_numbers: resultsJson, special_numbers: specialResults });
      expect(state.tiers).toMatchObject([{ winners_count: 2, prize_amount: 10 }]);
    },
  );

  it.each([true, false])("ponawia brak numeru bez przyjęcia pustej odpowiedzi (%s)", async (ready) => {
    fetchLottoGenericPrizesMock.mockResolvedValue([]);
    const group = {
      drawDate: "2026-06-01T20:00:00Z",
      results: [{ gameType: "Lotto", resultsJson: [1, 2, 3, 4, 5, 6] }],
    };
    fetchResults.mockResolvedValueOnce([group]).mockResolvedValueOnce(ready ? [{ ...group, drawSystemId: 7352 }] : []);
    expect(await post("trigger-sync")).toMatchObject({
      status: ready ? "completed" : "failed",
      created: ready ? 1 : 0,
    });
    expect(fetchResults).toHaveBeenCalledTimes(2);
    expect(state.syncJobs[0].logs_json).toMatchObject([{ retriedDay: "2026-06-01" }]);
    if (!ready) expect(state.syncJobs[0].error_message).toContain("Brak identyfikatora");
  });

  it("rejects ambiguous, untyped and invalid results before any write", async () => {
    const item = { gameType: "Lotto", resultsJson: [1, 2, 3, 4, 5, 6] };
    fetchResults.mockResolvedValue([
      { drawSystemId: 7352, drawDate: "2026-06-01T20:00:00Z", results: [item, item, { ...item, gameType: undefined }] },
      { drawSystemId: 7353, drawDate: "2026-06-01T20:00:00Z", results: [{ ...item, resultsJson: [1, 2, 3, 4, 5, 5] }] },
    ]);
    expect(await post("trigger-sync")).toMatchObject({ status: "failed", created: 0, skipped: 4 });
    expect(state.tiers).toEqual([]);
  });

  it("includes the full Warsaw day and paginates prizes beyond 1000 results", async () => {
    state.results = Array.from({ length: 1001 }, (_, i) => ({
      id: String(i),
      game_id: "game-1",
      draw_system_id: i + 1,
      draw_date: i === 0 ? "2026-05-31T22:00:00.000Z" : "2026-06-01T21:59:59.999Z",
    }));
    state.results.push({ ...state.results[0], draw_date: "2026-06-01T22:00:00.000Z" });
    fetchLottoGenericPrizesMock.mockResolvedValue([]);
    expect(await post("sync-prizes")).toMatchObject({ status: "completed", totals: { results_processed: 1001 } });
  });

  it("uses chat output and rejects malformed dream responses before displaying them", async () => {
    const invoke = vi.spyOn(globalThis, "fetch");
    const args = { keywords: "las", consent_given: true };
    try {
      expect(await post("ai/dream-numbers", { ...args, consent_given: false })).toMatchObject({ http: 400 });
      expect(invoke).not.toHaveBeenCalled();
      for (const output of [
        "bad",
        "null",
        JSON.stringify({ numbers: [1, 2, 3, 4, 5, 6], narrative: "Zagraj tym zestawem!" }),
        ...[
          [1, 2, 3],
          [1, 1, 2, 3, 4, 5],
          [1, 2, 3, 4, 5, 50],
        ].map((numbers) => JSON.stringify({ numbers, narrative: "opis" })),
      ]) {
        invoke.mockResolvedValueOnce(Response.json({ output }));
        expect(await post("ai/dream-numbers", args)).toMatchObject({ http: 502 });
      }
      const result = { numbers: [1, 2, 3, 4, 5, 6], narrative: "opis" };
      invoke.mockResolvedValueOnce(Response.json({ output: JSON.stringify(result) }));
      expect(await post("ai/dream-numbers", args)).toMatchObject(result);
      expect(JSON.parse(String(invoke.mock.calls[0][1]?.body))).toMatchObject({
        category: "chat",
        metadata: { source: "dream_numbers" },
      });
    } finally {
      invoke.mockRestore();
    }
  });

  it("retries statistics after an RPC error without duplicating or rewriting unchanged results", async () => {
    state.results = [];
    fetchResults.mockResolvedValue([
      {
        drawSystemId: 103,
        drawDate: "2026-06-01T20:00:00Z",
        results: [{ gameType: "Lotto", resultsJson: [1, 2, 3, 4, 5, 6] }],
      },
    ]);
    fetchLottoGenericPrizesMock.mockResolvedValue([]);
    computeStats.mockResolvedValueOnce({ data: null, error: { message: "private-db-error" } });
    expect(await post("trigger-sync")).toMatchObject({ status: "failed", created: 1 });
    expect(state.syncJobs[0]).toMatchObject({ status: "failed", records_created: 1 });
    expect(state.syncJobs[0].error_message).not.toContain("private-db-error");
    const result = state.results[0];
    result.draw_date = "2026-06-01T20:00:00+00:00";
    expect(await post("trigger-sync")).toMatchObject({ status: "completed", created: 0, updated: 0, skipped: 1 });
    expect(state.results).toEqual([{ ...result, draw_date: "2026-06-01T20:00:00+00:00" }]);
    expect(computeStats.mock.calls).toEqual([["running"], ["running"]]);
  });

  it("skips a current snapshot but recomputes after corrections and failed jobs", async () => {
    for (const result of state.results) result.updated_at = "2026-01-01T00:00:00Z";
    state.snapshot = { computed_at: "2026-02-01T00:00:00Z", total_draws: 2, date_to: state.results[1].draw_date };
    expect(await post("trigger-sync")).toMatchObject({ status: "completed" });
    expect(computeStats).not.toHaveBeenCalled();
    state.results[0].updated_at = "2026-03-01T00:00:00Z";
    computeStats.mockResolvedValueOnce({ data: null, error: { message: "timeout" } });
    expect(await post("trigger-sync")).toMatchObject({ status: "failed" });
    state.results[0].updated_at = "2026-01-01T00:00:00Z";
    expect(await post("trigger-sync")).toMatchObject({ status: "completed" });
    expect(computeStats).toHaveBeenCalledTimes(2);
  });

  it("reports failed statistics in sync-current totals", async () => {
    computeStats.mockResolvedValueOnce({ data: null, error: { message: "timeout" } });
    expect(await post("sync-current")).toMatchObject({ status: "completed_with_errors", totals: { failed: 1 } });
  });

  it("liczy doby w Warszawie również przy zmianie czasu i po północy", async () => {
    const r = await post("trigger-sync", { date_from: "2026-03-28T23:00:00Z", date_to: "2026-03-29T21:59:59Z" });
    expect(r.status).toBe("completed");
    expect(fetchResults.mock.calls.map(([p]) => p.drawDateIso)).toEqual(["2026-03-29T12:00:00.000Z"]);
    fetchResults.mockClear();
    state.results = [{ ...state.results[0], draw_date: "2026-06-01T22:15:00Z" }];
    await post("trigger-sync", { date_from: undefined, date_to: "2026-06-02" });
    expect(fetchResults.mock.calls.map(([p]) => p.drawDateIso)).toEqual(["2026-06-02T12:00:00.000Z"]);
  });
  it.each([
    ["2026-03-29", "2026-03-28T23:15:00Z"],
    ["2026-10-25", "2026-10-24T22:15:00Z"],
  ])("traktuje mieszane daty jako ten sam dzień w Warszawie: %s", async (day, instant) => {
    expect(await post("trigger-sync", { date_from: day, date_to: instant })).toMatchObject({ status: "completed" });
    expect(fetchResults.mock.calls.map(([p]) => p.drawDateIso)).toEqual([`${day}T12:00:00.000Z`]);
  });
  it.each(["trigger-sync", "sync-jackpots"])(
    "nie potwierdza zakończonego przez inny proces zadania %s",
    async (route) => {
      state.lostJob = true;
      fetchLottoGameInfoMock.mockResolvedValue({ gameType: "Lotto", draws: "wt" });
      fetchLottoGameJackpotMock.mockResolvedValue({ jackpotValue: 5 });
      const outcome = await post(route);
      expect(state.syncJobs[0].status).toBe("failed");
      expect(outcome.status).not.toBe("completed");
    },
  );
  it("import rozróżnia błędy danych, duplikaty oraz awarię zapisu", async () => {
    const mapping = { draw_system_id: 0, draw_date: 1, main_numbers: 2 };
    const valid = ["333", "2026-06-01", "1 2 3 4 5 6"];
    const result = await post("import", {
      mapping,
      rows: [
        valid,
        valid,
        ["334", "2026-06-01", "-1 2 3 4 5 6"],
        ["335", "2026-02-31", valid[2]],
        ["336", "2026-06-01", "1 2 3 4 5 6e0"],
      ],
    });
    expect(result).toMatchObject({ status: "completed_with_errors", created: 1, skipped: 1, errors: 3 });
    expect(state.imports[0]).toMatchObject({ status: "completed_with_errors", error_count: 3 });
    state.failTables = { draw_results: "internal-db-message" };
    const failure = await post("import", { mapping, rows: [valid] });
    expect(failure).toMatchObject({ status: "failed", created: 0, skipped: 0, errors: 1 });
    expect(JSON.stringify(failure)).not.toContain("internal-db-message");
    expect((await post("import", { mapping: { ...mapping, draw_date: 0 }, rows: [valid] })).http).toBe(400);
  });
  it("does not complete CSV import before statistics succeed", async () => {
    computeStats.mockResolvedValueOnce({ data: null, error: { message: "timeout" } });
    const params = {
      rows: [["110", "2026-06-01", "1 2 3 4 5 6"]],
      mapping: { draw_system_id: 0, draw_date: 1, main_numbers: 2 },
    };
    expect(await post("import", params)).toMatchObject({
      http: 500,
      created: 1,
      status: "failed",
      statistics_failed: true,
    });
    expect(state.imports[0]).toMatchObject({ status: "failed", processed_count: 1 });
    expect(await post("import", params)).toMatchObject({
      http: 200,
      created: 0,
      skipped: 1,
      errors: 0,
      status: "completed",
    });
    expect(computeStats.mock.calls).toEqual([["processing"], ["processing"]]);
    expect(state.results).toHaveLength(3);
    expect(state.results[2]).not.toHaveProperty("raw_payload.imported_by");
    expect(state.results[2]).not.toHaveProperty("raw_payload.file");
  });

  it.each(["reviews", "ai/question", "ai/strategies"])(
    "wymaga uprawnień przed odczytem danych dla %s",
    async (route) => {
      const authClient = activeDrawsUser("user-1");
      mockCreateClient.mockImplementation((_url: string, key: string) =>
        key === "anon-key" ? authClient : createServiceClient(state, false),
      );
      expect(await post(route, { consent_given: true })).toMatchObject({ http: 403, code: "forbidden" });
    },
  );

  it("requires draws.sync for /api/draws/sync-prizes", async () => {
    const req = createJsonRequest(
      "POST",
      "/api/draws/sync-prizes",
      { game_id: "game-1", date_from: "2026-06-28T00:00:00Z", date_to: "2026-06-29T00:00:00Z" },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();

    const authClient = activeDrawsUser("user-1");

    mockCreateClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return createServiceClient(state, false);
      throw new Error(`Unexpected key: ${key}`);
    });

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(getBody())).toMatchObject({ code: "forbidden" });
  });

  it("syncs prize rows for selected game results", async () => {
    fetchLottoGenericPrizesMock
      .mockResolvedValueOnce([
        {
          gameType: "Lotto",
          drawSystemId: 101,
          prizes: {
            1: { prize: 2, prizeValue: 24.5 },
            jackpot: { prize: 1, prizeValue: 12000000 },
          },
        },
      ])
      .mockResolvedValueOnce([{ gameType: "Lotto", drawSystemId: 102, prizes: { 2: { prize: 4, prizeValue: 12 } } }]);

    const req = createJsonRequest(
      "POST",
      "/api/draws/sync-prizes",
      { game_id: "game-1" },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(state.tiers.length).toBeGreaterThan(0);
    expect(state.tiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ draw_result_id: "result-2", tier_code: "2", winners_count: 4, prize_amount: 12 }),
      ]),
    );
    expect(JSON.parse(getBody())).toMatchObject({
      status: "completed",
      totals: {
        games_processed: 1,
        failed: 0,
      },
    });
    expect(state.syncJobs.some((job) => job.job_type === "prizes_sync")).toBe(true);
  });

  it("fails when prize tier upsert fails", async () => {
    state.failTables = { draw_result_tiers: "tier upsert failed" };
    fetchLottoGenericPrizesMock.mockResolvedValue([
      { gameType: "Lotto", drawSystemId: 101, prizes: { 1: { prize: 2, prizeValue: 24.5 } } },
    ]);

    const req = createJsonRequest(
      "POST",
      "/api/draws/sync-prizes",
      { game_id: "game-1" },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(500);
    expect(JSON.parse(getBody())).toMatchObject({ code: "validation_error" });
  });

  describe("Eurojackpot", () => {
    const row = {
      gameType: "EuroJackpot",
      drawSystemId: 730,
      prizes: { 1: { prize: 0, prizeValue: 0 }, 2: { prize: 1, prizeValue: 2131931.6 }, degree: 2 },
      countriesPrizes: [{ degree: 2, countWinners: 3, prizesValues: 172548.5 }],
    };

    beforeEach(() => {
      state.games[0].key = "eurojackpot";
      state.results = [{ id: "euro", game_id: "game-1", draw_system_id: 730, draw_date: "2026-06-01T18:00:00Z" }];
    });

    it("imports only the draw's prize map and preserves zeroes", async () => {
      fetchLottoEurojackpotPrizesMock.mockResolvedValue([row]);
      expect(await post("sync-prizes")).toMatchObject({ http: 200, totals: { tier_rows_upserted: 2 } });
      expect(state.tiers).toMatchObject([
        { draw_result_id: "euro", tier_code: "1", winners_count: 0, prize_amount: 0 },
        { draw_result_id: "euro", tier_code: "2", winners_count: 1, prize_amount: 2131931.6 },
      ]);
    });

    it.each([
      { rows: [{ ...row, drawSystemId: 731 }] },
      { rows: [{ ...row, gameType: "Lotto" }] },
      { rows: [row, row] },
    ])("rejects mismatched or duplicate prize rows ($#)", async ({ rows }) => {
      fetchLottoEurojackpotPrizesMock.mockResolvedValue(rows);
      expect(await post("sync-prizes")).toMatchObject({ http: 502 });
      expect(state.tiers).toEqual([]);
    });
  });

  it("pairs Keno winners with amounts by tier code, including zero", async () => {
    state.games[0].key = "keno";
    state.results = [{ id: "keno", game_id: "game-1", draw_system_id: 22, draw_date: "2026-06-01T18:00:00Z" }];
    fetchLottoKenoPrizesMock.mockResolvedValue([
      { gameType: "Keno", drawSystemId: 22, prizes: { 1: 0, 3: 7 }, prizesValues: { 1: 0, 2: 99, 3: 15 } },
    ]);
    expect(await post("sync-prizes")).toMatchObject({ http: 200 });
    expect(state.tiers).toMatchObject([
      { tier_code: "1", winners_count: 0, prize_amount: 0 },
      { tier_code: "3", winners_count: 7, prize_amount: 15 },
    ]);
  });

  it.each([true, false])("respects prizesEmpty=%s and ignores bonus metadata in Szybkie 600", async (prizesEmpty) => {
    state.games[0].key = "szybkie_600";
    state.results = [{ id: "fast", game_id: "game-1", draw_system_id: 33, draw_date: "2026-06-01T18:00:00Z" }];
    fetchLottoSzybkie600PrizesMock.mockResolvedValue([
      {
        gameType: "Szybkie600",
        drawSystemId: 33,
        prizesEmpty,
        prizes: { 1: { prize: 0, prizeValue: 31200 } },
        bonus: 2,
      },
    ]);
    expect(await post("sync-prizes")).toMatchObject({ http: 200 });
    expect(state.tiers).toMatchObject(prizesEmpty ? [] : [{ tier_code: "1", winners_count: 0, prize_amount: 31200 }]);
  });

  describe("bieżące wygrane", () => {
    const fast = (id: number) => ({
      drawSystemId: id,
      drawDate: new Date(Date.UTC(2026, 5, 1, 10, id)).toISOString(),
      results: [{ gameType: "Szybkie600", resultsJson: [1, 2, 3, 4, 5, 6] }],
    });
    const prizes = ({ drawSystemId }: { drawSystemId: number }) => [
      {
        drawSystemId,
        gameType: "Szybkie600",
        prizes: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, { prize: 0, prizeValue: i * 10 }])),
      },
    ];
    beforeEach(() => {
      state.games[0].key = "szybkie_600";
      state.results = [];
      fetchResults.mockResolvedValue([fast(1)]);
      fetchLottoSzybkie600PrizesMock.mockImplementation(prizes);
    });

    it("uzupełnia progi po pustej odpowiedzi, także dla niezmienionego wyniku", async () => {
      fetchLottoSzybkie600PrizesMock.mockResolvedValueOnce([]);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", created: 1 });
      expect(state.syncJobs[0].logs_json).toMatchObject([{ prizes: { pending: 1, written: 0 } }]);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", skipped: 1 });
      expect(state.tiers).toHaveLength(5);
      expect(writePrizes).toHaveBeenCalledTimes(1);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", skipped: 1 });
      expect(fetchLottoSzybkie600PrizesMock).toHaveBeenCalledTimes(2);
      state.tiers.pop();
      await post("trigger-sync");
      expect(state.tiers).toHaveLength(5);
      expect(writePrizes).toHaveBeenCalledTimes(2);
    });

    it("po korekcie liczb pobiera progi ponownie", async () => {
      await post("trigger-sync");
      const correction = fast(1);
      correction.results[0].resultsJson[5] = 7;
      fetchResults.mockResolvedValue([correction]);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", updated: 1 });
      expect(fetchLottoSzybkie600PrizesMock).toHaveBeenCalledTimes(2);
      expect(state.tiers).toHaveLength(5);
    });

    it("ogranicza pracę na cykl i nadrabia starsze wyniki", async () => {
      fetchResults.mockResolvedValue(Array.from({ length: 20 }, (_, i) => fast(i + 1)));
      await post("trigger-sync");
      expect(fetchLottoSzybkie600PrizesMock.mock.calls.map(([p]) => p.drawSystemId)).toEqual([
        20, 19, 18, 17, 16, 15, 14, 13, 4, 3, 2, 1,
      ]);
      expect(state.syncJobs[0].logs_json).toMatchObject([{ prizes: { missing: 20, attempted: 12, written: 60 } }]);
      await post("trigger-sync");
      expect(fetchLottoSzybkie600PrizesMock).toHaveBeenCalledTimes(20);
      expect(state.tiers).toHaveLength(100);
    });

    it("po awarii przerywa serię i przy kolejnym cyklu ponawia brakujące", async () => {
      fetchResults.mockResolvedValue([fast(1), fast(2)]);
      fetchLottoSzybkie600PrizesMock.mockRejectedValueOnce(new Error("network"));
      expect(await post("trigger-sync")).toMatchObject({ status: "failed", created: 2 });
      expect(fetchLottoSzybkie600PrizesMock).toHaveBeenCalledTimes(1);
      expect(await post("trigger-sync")).toMatchObject({ status: "completed", skipped: 2 });
      expect(state.tiers).toHaveLength(10);
    });

    it("nie zmienia wyników i progów w trakcie weryfikacji", async () => {
      state.results = [
        {
          id: "hold",
          game_id: "game-1",
          draw_system_id: 1,
          draw_date: fast(1).drawDate,
          draw_result_reviews: { reason: "identity" },
        },
      ];
      expect(await post("trigger-sync")).toMatchObject({ skipped: 1, updated: 0 });
      expect(await post("sync-prizes")).toMatchObject({ totals: { results_skipped: 1 } });
      expect(fetchLottoSzybkie600PrizesMock).not.toHaveBeenCalled();
    });

    it("Keno z liczbami wygranych nie czeka na brakujące w źródle kwoty", async () => {
      state.games[0].key = "keno";
      fetchResults.mockResolvedValue([
        { ...fast(1), results: [{ gameType: "Keno", resultsJson: Array.from({ length: 20 }, (_, i) => i + 1) }] },
      ]);
      fetchLottoKenoPrizesMock.mockResolvedValue([
        {
          gameType: "Keno",
          drawSystemId: 1,
          prizes: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, 0])),
        },
      ]);
      await post("trigger-sync");
      await post("trigger-sync");
      expect(fetchLottoKenoPrizesMock).toHaveBeenCalledTimes(1);
      expect(writePrizes).toHaveBeenCalledTimes(1);
      expect(state.tiers).toHaveLength(40);
    });
  });

  it("parses MultiMulti parallel prize map (tier -> winners count)", async () => {
    state.games.push({ id: "game-3", key: "multi_multi", name: "Multi Multi", is_active: true, ui_order: 4 });
    state.results.push({
      id: "result-3",
      game_id: "game-3",
      draw_system_id: 301,
      draw_date: new Date(Date.now() - 86_400_000).toISOString(),
    });
    fetchLottoMultiMultiPrizesMock.mockResolvedValue([
      { gameType: "MultiMulti", prizes: { "1": 45, "2": 60 }, prizesValues: null, drawSystemId: 301 },
    ]);

    const req = createJsonRequest(
      "POST",
      "/api/draws/sync-prizes",
      { game_id: "game-3" },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(200);
    expect(state.tiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ draw_result_id: "result-3", tier_code: "1", winners_count: 45, prize_amount: null }),
        expect.objectContaining({ draw_result_id: "result-3", tier_code: "2", winners_count: 60, prize_amount: null }),
      ]),
    );
    expect(JSON.parse(getBody())).toMatchObject({
      status: "completed",
      totals: { games_processed: 1, failed: 0, tier_rows_upserted: 2 },
    });
  });

  it("returns 200 with totals for /api/draws/sync-jackpots", async () => {
    fetchLottoGameInfoMock
      .mockResolvedValueOnce({
        gameType: "Lotto",
        couponPrice: "3 zł za zakład",
        draws: "wt, czw, sob",
        nextDrawDate: "2026-06-27T20:00:00Z",
        closestPrizeValue: 24.5,
        closestPrizePoolType: "III stopień",
        playSitePath: "/graj/lotto",
      })
      .mockResolvedValueOnce({
        gameType: "MiniLotto",
        couponPrice: "2 zł za zakład",
        draws: "codziennie",
        nextDrawDate: "2026-06-27T18:40:00Z",
        closestPrizeValue: 12,
        closestPrizePoolType: "IV stopień",
        playSitePath: "/graj/mini-lotto",
      });
    fetchLottoGameJackpotMock
      .mockResolvedValueOnce({ jackpotValue: 12000000, jackpotPlusValue: 1000000, closestDraw: "2026-06-27T20:00:00Z" })
      .mockResolvedValueOnce({ jackpotValue: 450000, jackpotPlusValue: null, nextDrawDate: "2026-06-27T18:40:00Z" });

    const req = createJsonRequest("POST", "/api/draws/sync-jackpots", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(state.gameInfos).toHaveLength(2);
    expect(state.jackpots).toHaveLength(2);
    expect(state.gameInfos[0]).toMatchObject({
      game_id: "game-1",
      external_game_type: "Lotto",
      coupon_price_text: "3 zł za zakład",
      play_site_path: "/graj/lotto",
    });
    expect(state.jackpots[0]).toMatchObject({
      game_id: "game-1",
      jackpot_value: 12000000,
      jackpot_plus_value: 1000000,
      source_ref: "lotto.pl:Lotto",
    });
    expect(JSON.parse(getBody())).toMatchObject({
      status: "completed",
      totals: {
        games_processed: 2,
        game_infos_upserted: 2,
        jackpot_snapshots_upserted: 2,
        failed: 0,
      },
    });
    expect(state.syncJobs.some((job) => job.job_type === "jackpots_sync")).toBe(true);
  });

  it("requires draws.sync for /api/draws/sync-jackpots", async () => {
    const req = createJsonRequest("POST", "/api/draws/sync-jackpots", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    const authClient = activeDrawsUser("user-1");

    mockCreateClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return createServiceClient(state, false);
      throw new Error(`Unexpected key: ${key}`);
    });

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(getBody())).toMatchObject({ code: "forbidden" });
  });

  it("fails when jackpot metadata upsert fails", async () => {
    state.failTables = { draw_game_infos: "game info upsert failed" };
    fetchLottoGameInfoMock.mockResolvedValue({ gameType: "Lotto", couponPrice: "3 zł za zakład" });
    fetchLottoGameJackpotMock.mockResolvedValue({ jackpotValue: 12000000, closestDraw: "2026-06-27T20:00:00Z" });

    const req = createJsonRequest("POST", "/api/draws/sync-jackpots", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(500);
    expect(JSON.parse(getBody())).toMatchObject({ code: "validation_error" });
  });
  it.each(["info", "jackpot", "empty"])("nie nadpisuje danych niepełnym odczytem (%s)", async (failure) => {
    fetchLottoGameInfoMock.mockResolvedValue({ gameType: "Lotto", draws: "wt" });
    fetchLottoGameJackpotMock.mockResolvedValue({ jackpotValue: 6 });
    if (failure === "info") fetchLottoGameInfoMock.mockRejectedValueOnce(Error("test-only"));
    if (failure === "jackpot") fetchLottoGameJackpotMock.mockRejectedValueOnce(Error("test-only"));
    if (failure === "empty") fetchLottoGameJackpotMock.mockResolvedValueOnce(null);
    const result = await post("sync-jackpots");
    expect(state.gameInfos).toEqual([]);
    expect(state.jackpots).toEqual([]);
    expect(result).toMatchObject({ status: "completed_with_errors", totals: { failed: 1 } });
    expect(state.syncJobs[0].status).toBe("failed");
  });

  it("syncs highest wins into draw_highest_wins", async () => {
    fetchLottoHighestWinsMock.mockResolvedValue({
      items: [
        {
          gameType: "Lotto",
          amountFixed: 12000000,
          bonus: 1000000,
          winDateUtc: "2026-06-20T20:00:00Z",
          place: "Warszawa",
          address: "ul. Testowa 1",
          rank: "I",
        },
        {
          gameType: "MiniLotto",
          amountFixed: 450000,
          bonus: null,
          winDateUtc: "2026-06-19T18:40:00Z",
          place: "Kraków",
          address: "ul. Przykładowa 2",
          rank: "I",
        },
      ],
    });

    const req = createJsonRequest("POST", "/api/draws/sync-highest-wins", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(fetchLottoHighestWinsMock).toHaveBeenCalledWith(expect.objectContaining({ games: ["Lotto", "MiniLotto"] }));
    expect(state.highestWins).toHaveLength(2);
    expect(state.highestWins).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          game_id: "game-1",
          external_game_type: "Lotto",
          source_ref: "lotto.pl:Lotto:2026-06-20T20:00:00Z:12000000:I:Warszawa:ul. Testowa 1",
        }),
        expect.objectContaining({
          game_id: "game-2",
          external_game_type: "MiniLotto",
          source_ref: "lotto.pl:MiniLotto:2026-06-19T18:40:00Z:450000:I:Kraków:ul. Przykładowa 2",
        }),
      ]),
    );
    expect(JSON.parse(getBody())).toMatchObject({
      status: "completed",
      totals: {
        games_processed: 2,
        highest_wins_upserted: 2,
        failed: 0,
      },
    });
    expect(state.syncJobs.some((job) => job.job_type === "highest_wins_sync")).toBe(true);
  });

  it("does not create jackpot snapshots for empty payloads", async () => {
    fetchLottoGameInfoMock.mockResolvedValue(null);
    fetchLottoGameJackpotMock.mockResolvedValue(null);

    const req = createJsonRequest("POST", "/api/draws/sync-jackpots", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(200);
    expect(state.jackpots).toHaveLength(0);
    expect(JSON.parse(getBody())).toMatchObject({
      totals: { jackpot_snapshots_upserted: 0 },
    });
  });

  it("builds distinct highest win source refs for same date amount and rank", async () => {
    fetchLottoHighestWinsMock.mockResolvedValue({
      items: [
        {
          gameType: "Lotto",
          amountFixed: 12000000,
          winDateUtc: "2026-06-20T20:00:00Z",
          rank: "I",
          place: "Warszawa",
          address: "ul. Testowa 1",
        },
        {
          gameType: "Lotto",
          amountFixed: 12000000,
          winDateUtc: "2026-06-20T20:00:00Z",
          rank: "I",
          place: "Poznań",
          address: "ul. Druga 2",
        },
      ],
    });

    const req = createJsonRequest("POST", "/api/draws/sync-highest-wins", {}, { authorization: "Bearer token" });
    const { res } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(200);
    expect(state.highestWins).toHaveLength(2);
    expect(new Set(state.highestWins.map((row) => row.source_ref)).size).toBe(2);
  });

  it("requires draws.sync for /api/draws/sync-highest-wins", async () => {
    const req = createJsonRequest("POST", "/api/draws/sync-highest-wins", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    const authClient = activeDrawsUser("user-1");

    mockCreateClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return createServiceClient(state, false);
      throw new Error(`Unexpected key: ${key}`);
    });

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(getBody())).toMatchObject({ code: "forbidden" });
  });

  it("fails when highest win upsert fails", async () => {
    state.failTables = { draw_highest_wins: "highest win upsert failed" };
    fetchLottoHighestWinsMock.mockResolvedValue({
      items: [{ gameType: "Lotto", amountFixed: 12000000, winDateUtc: "2026-06-20T20:00:00Z", rank: "I" }],
    });

    const req = createJsonRequest("POST", "/api/draws/sync-highest-wins", {}, { authorization: "Bearer token" });
    const { res, getBody } = createResponseRecorder();

    await handleDrawsApiRequest(req, res);

    expect(res.statusCode).toBe(500);
    expect(JSON.parse(getBody())).toMatchObject({ code: "validation_error" });
  });
});
