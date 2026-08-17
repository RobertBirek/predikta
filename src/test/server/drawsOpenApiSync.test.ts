import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReadLimitedJsonBody = vi.fn();
const mockCreateClient = vi.fn();
const fetchLottoGenericPrizesMock = vi.fn();
const fetchLottoGameInfoMock = vi.fn();
const fetchLottoGameJackpotMock = vi.fn();
const fetchLottoHighestWinsMock = vi.fn();
const fetchLottoMultiMultiPrizesMock = vi.fn();
const fetchLottoKenoPrizesMock = vi.fn();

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
    fetchLottoGenericPrizes: (...args: unknown[]) => fetchLottoGenericPrizesMock(...args),
    fetchLottoGameInfo: (...args: unknown[]) => fetchLottoGameInfoMock(...args),
    fetchLottoGameJackpot: (...args: unknown[]) => fetchLottoGameJackpotMock(...args),
    fetchLottoHighestWins: (...args: unknown[]) => fetchLottoHighestWinsMock(...args),
    fetchLottoMultiMultiPrizes: (...args: unknown[]) => fetchLottoMultiMultiPrizesMock(...args),
    fetchLottoKenoPrizes: (...args: unknown[]) => fetchLottoKenoPrizesMock(...args),
  };
});

import { handleDrawsApiRequest } from "../../../server/domains/draws/router";

type DrawGame = { id: string; key: string; name: string; is_active?: boolean; ui_order?: number };
type DrawResult = { id: string; game_id: string; draw_system_id: number; draw_date: string };
type MockState = {
  games: DrawGame[];
  results: DrawResult[];
  tiers: Array<Record<string, unknown>>;
  gameInfos: Array<Record<string, unknown>>;
  jackpots: Array<Record<string, unknown>>;
  highestWins: Array<Record<string, unknown>>;
  syncJobs: Array<Record<string, unknown>>;
  failTables?: Partial<
    Record<"draw_result_tiers" | "draw_game_infos" | "draw_jackpot_snapshots" | "draw_highest_wins", string>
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
      return { data: null, error: null };
    }

    throw new Error(`Unexpected rpc: ${fn}`);
  });

  const from = vi.fn((table: string) => {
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

    if (table === "draw_results") {
      const queryState: { gameId?: string; dateFrom?: string; dateTo?: string } = {};
      const execList = async () => ({
        data: state.results.filter((result) => {
          if (queryState.gameId && result.game_id !== queryState.gameId) return false;
          if (queryState.dateFrom && result.draw_date < queryState.dateFrom) return false;
          if (queryState.dateTo && result.draw_date > queryState.dateTo) return false;
          return true;
        }),
        error: null,
      });

      const query = {
        eq: vi.fn((column: string, value: unknown) => {
          if (column === "game_id") queryState.gameId = String(value);
          return query;
        }),
        gte: vi.fn((column: string, value: unknown) => {
          if (column === "draw_date") queryState.dateFrom = String(value);
          return query;
        }),
        lte: vi.fn((column: string, value: unknown) => {
          if (column === "draw_date") queryState.dateTo = String(value);
          return query;
        }),
        order: vi.fn(() => createThenableResult(execList)),
      };

      return {
        select: vi.fn(() => query),
      };
    }

    if (table === "draw_result_tiers") {
      return {
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          if (state.failTables?.draw_result_tiers) {
            return { data: null, error: { message: state.failTables.draw_result_tiers } };
          }
          state.tiers.push(payload);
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

    if (table === "draw_sync_jobs") {
      return {
        insert: vi.fn((payload: Record<string, unknown>) => {
          const row = { id: `sync-job-${state.syncJobs.length + 1}`, ...payload };
          state.syncJobs.push(row);

          return {
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { id: row.id }, error: null })),
            })),
          };
        }),
        update: vi.fn((payload: Record<string, unknown>) => ({
          eq: vi.fn(async (column: string, value: unknown) => {
            if (column === "id") {
              const job = state.syncJobs.find((syncJob) => syncJob.id === value);
              if (job) Object.assign(job, payload);
            }
            return { data: null, error: null };
          }),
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
    process.env.LOTTO_API_KEY = "test-lotto-key";
    process.env.LOTTO_API_BASE_URL = "https://developers.lotto.pl";

    // Daty dynamiczne względem `new Date()`, żeby wyniki zawsze mieściły się
    // w domyślnym oknie syncu (30 dni wstecz) — inaczej test rotuje się w czasie.
    const nowMs = Date.now();
    const twoDaysAgoIso = new Date(nowMs - 2 * 86_400_000).toISOString();
    const yesterdayIso = new Date(nowMs - 86_400_000).toISOString();

    state = {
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

    const authClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: "user-1" } },
          error: null,
        })),
      },
    };

    const serviceClient = createServiceClient(state, true);

    mockCreateClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return serviceClient;
      throw new Error(`Unexpected key: ${key}`);
    });
  });

  it("requires draws.sync for /api/draws/sync-prizes", async () => {
    const req = createJsonRequest(
      "POST",
      "/api/draws/sync-prizes",
      { game_id: "game-1", date_from: "2026-06-28T00:00:00Z", date_to: "2026-06-29T00:00:00Z" },
      { authorization: "Bearer token" },
    );
    const { res, getBody } = createResponseRecorder();

    const authClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: "user-1" } },
          error: null,
        })),
      },
    };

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
          prizes: {
            1: { prize: 2, prizeValue: 24.5 },
            jackpot: { prize: 1, prizeValue: 12000000 },
          },
        },
      ])
      .mockResolvedValueOnce([{ prizes: { 2: { prize: 4, prizeValue: 12 } } }]);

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
    fetchLottoGenericPrizesMock.mockResolvedValue([{ prizes: { 1: { prize: 2, prizeValue: 24.5 } } }]);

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

  it("parses MultiMulti parallel prize map (tier -> winners count)", async () => {
    state.games.push({ id: "game-3", key: "multi_multi", name: "Multi Multi", is_active: true, ui_order: 4 });
    state.results.push({
      id: "result-3",
      game_id: "game-3",
      draw_system_id: 301,
      draw_date: new Date(Date.now() - 86_400_000).toISOString(),
    });
    fetchLottoMultiMultiPrizesMock.mockResolvedValue([
      { prizes: { "1": 45, "2": 60 }, prizesValues: null, drawSystemId: 301 },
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

    const authClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: "user-1" } },
          error: null,
        })),
      },
    };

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

    const authClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: "user-1" } },
          error: null,
        })),
      },
    };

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
