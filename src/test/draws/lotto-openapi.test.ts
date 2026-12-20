import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildLottoDrawResultsUrl,
  buildLottoGameJackpotUrl,
  buildLottoGenericPrizesUrl,
  buildLottoHighestWinsUrl,
  fetchLottoDrawResultsForDate,
  fetchLottoEurojackpotPrizes,
  fetchLottoGameInfo,
  fetchLottoGameJackpot,
  fetchLottoHighestWins,
  fetchLottoKenoPrizes,
  fetchLottoMultiMultiPrizes,
  fetchLottoSzybkie600Prizes,
  getLottoApiGameType,
  supportsLottoGenericPrizes,
} from "../../../server/domains/draws/lotto-openapi";

describe("lotto-openapi helpers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("pobiera strony według totalRows bez showMorePossible, numerując je od 1", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ totalRows: 3, items: [{ drawSystemId: 3 }, { drawSystemId: 2 }] })),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ totalRows: 3, items: [{ drawSystemId: 1 }] })));
    vi.stubGlobal("fetch", request);
    const rows = await fetchLottoDrawResultsForDate({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test",
      gameType: "Keno",
      drawDateIso: "2026-12-18T12:00:00Z",
      pageSize: 2,
    });
    expect(rows.map((r) => r.drawSystemId)).toEqual([3, 2, 1]);
    expect(request.mock.calls.map(([url]) => new URL(url).searchParams.get("index"))).toEqual(["1", "2"]);
  });
  it("nie uznaje pustej strony za kompletny dzień", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ totalRows: 3, items: [] }))));
    await expect(
      fetchLottoDrawResultsForDate({
        baseUrl: "https://developers.lotto.pl",
        apiKey: "test",
        gameType: "Szybkie600",
        drawDateIso: "2026-12-18T12:00:00Z",
      }),
    ).rejects.toThrow("strona wyników");
  });
  it("obsługuje dzień bez losowania i dwie gry pod jednym numerem", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              totalRows: 1,
              items: [
                { drawSystemId: 3877, gameType: "EkstraPensja" },
                { drawSystemId: 3877, gameType: "EkstraPremia" },
              ],
            }),
          ),
        ),
    );
    const input = { baseUrl: "https://developers.lotto.pl", apiKey: "test", drawDateIso: "2026-12-18T12:00:00Z" };
    expect(await fetchLottoDrawResultsForDate({ ...input, gameType: "Lotto" })).toEqual([]);
    expect(await fetchLottoDrawResultsForDate({ ...input, gameType: "EkstraPensja" })).toHaveLength(2);
  });
  it("maps internal draw keys to LOTTO OpenAPI game types", () => {
    expect(getLottoApiGameType("lotto")).toBe("Lotto");
    expect(getLottoApiGameType("lotto_plus")).toBe("LottoPlus");
    expect(getLottoApiGameType("eurojackpot")).toBe("EuroJackpot");
    expect(getLottoApiGameType("mini_lotto")).toBe("MiniLotto");
    expect(getLottoApiGameType("multi_multi")).toBe("MultiMulti");
    expect(getLottoApiGameType("ekstra_pensja")).toBe("EkstraPensja");
    expect(getLottoApiGameType("ekstra_premia")).toBe("EkstraPremia");
    expect(getLottoApiGameType("kaskada")).toBe("Kaskada");
    expect(getLottoApiGameType("keno")).toBe("Keno");
    expect(getLottoApiGameType("szybkie_600")).toBe("Szybkie600");
    expect(getLottoApiGameType("unknown_key")).toBeNull();
  });

  it("builds result URLs with the expected OpenAPI path and params", () => {
    const url = new URL(buildLottoDrawResultsUrl("https://developers.lotto.pl", "Lotto", "2026-06-26T12:00:00.000Z"));

    expect(url.pathname).toBe("/api/open/v1/lotteries/draw-results/by-date-per-game");
    expect(url.searchParams.get("gameType")).toBe("Lotto");
    expect(url.searchParams.get("drawDate")).toBe("2026-06-26T12:00:00.000Z");
    expect(url.searchParams.get("index")).toBe("1");
    expect(url.searchParams.get("size")).toBe("100");
    expect(url.searchParams.get("sort")).toBe("drawDate");
    expect(url.searchParams.get("order")).toBe("DESC");
  });

  it("builds generic prize URLs for supported games", () => {
    const url = new URL(buildLottoGenericPrizesUrl("https://developers.lotto.pl", "MiniLotto", 12345));
    expect(url.pathname).toBe("/api/open/v1/lotteries/draw-prizes/MiniLotto/12345");
  });

  it("builds jackpot and highest wins URLs", () => {
    const jackpotUrl = new URL(buildLottoGameJackpotUrl("https://developers.lotto.pl", "Lotto"));
    expect(jackpotUrl.pathname).toBe("/api/open/v1/lotteries/info/game-jackpot");
    expect(jackpotUrl.searchParams.get("gameType")).toBe("Lotto");

    const highestWinsUrl = new URL(buildLottoHighestWinsUrl("https://developers.lotto.pl", ["Lotto", "MiniLotto"]));
    expect(highestWinsUrl.pathname).toBe("/api/open/v1/lotteries/highest-wins");
    expect(highestWinsUrl.searchParams.get("games")).toBe("Lotto,MiniLotto");
    expect(highestWinsUrl.searchParams.get("index")).toBe("1");
    expect(highestWinsUrl.searchParams.get("size")).toBe("50");
    expect(highestWinsUrl.searchParams.get("sort")).toBe("winDateUtc");
    expect(highestWinsUrl.searchParams.get("order")).toBe("DESC");
  });

  it("reports which games support generic prize sync", () => {
    expect(supportsLottoGenericPrizes("Lotto")).toBe(true);
    expect(supportsLottoGenericPrizes("EuroJackpot")).toBe(false);
  });

  it("ponawia krótkie błędy 503 bez ujawniania treści odpowiedzi dostawcy", async () => {
    const api = vi.fn().mockImplementation(async () => new Response("private response", { status: 503 }));
    vi.stubGlobal("fetch", api);
    const result = fetchLottoDrawResultsForDate({
      baseUrl: "https://example.invalid",
      apiKey: "test",
      gameType: "Lotto",
      drawDateIso: "2026-06-01T12:00:00Z",
    }).catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toBe("LOTTO API 503");
    expect(api).toHaveBeenCalledTimes(3);
  });
  it("retries draw result fetch after a 429 response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: { get: () => null },
        text: async () => "rate limited",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
          items: [
            {
              drawSystemId: 123,
              drawDate: "2026-06-26T12:00:00.000Z",
              results: [{ drawSystemId: 123, resultsJson: [1, 2, 3] }],
            },
          ],
          showMorePossible: false,
          totalRows: 1,
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const promise = fetchLottoDrawResultsForDate({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      gameType: "Lotto",
      drawDateIso: "2026-06-26T12:00:00.000Z",
    });

    await vi.advanceTimersByTimeAsync(1000);
    const results = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
    expect(results[0]?.drawSystemId).toBe(123);
  });

  it("respects Retry-After when retrying after a 429 response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: { get: () => "2" },
        text: async () => "rate limited",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ items: [], showMorePossible: false, totalRows: 0 }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const promise = fetchLottoDrawResultsForDate({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      gameType: "Lotto",
      drawDateIso: "2026-06-26T12:00:00.000Z",
    });

    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null on 404 for the new core fetchers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
      headers: { get: () => null },
      text: async () => "not found",
    });

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchLottoGameInfo({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", gameType: "Lotto" }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoGameJackpot({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", gameType: "Lotto" }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoHighestWins({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", games: ["Lotto"] }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoEurojackpotPrizes({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", drawSystemId: 1 }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoMultiMultiPrizes({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", drawSystemId: 1 }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoKenoPrizes({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", drawSystemId: 1 }),
    ).resolves.toBeNull();
    await expect(
      fetchLottoSzybkie600Prizes({ baseUrl: "https://developers.lotto.pl", apiKey: "test-key", drawSystemId: 1 }),
    ).resolves.toBeNull();
  });

  it("aborts during Retry-After backoff when the signal is cancelled", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: { get: () => "10" },
      text: async () => "rate limited",
    });

    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const promise = fetchLottoGameInfo({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      gameType: "Lotto",
      signal: controller.signal,
    });

    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetches game info, jackpot and highest wins with expected URLs", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "Lotto", couponPrice: "3 zl" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "Lotto", jackpotValue: 12000000 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ items: [{ gameType: "Lotto", amountFixed: 12000000 }] }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const info = await fetchLottoGameInfo({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      gameType: "Lotto",
    });
    const jackpot = await fetchLottoGameJackpot({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      gameType: "Lotto",
    });
    const highestWins = await fetchLottoHighestWins({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      games: ["Lotto", "MiniLotto"],
    });

    expect(info).toMatchObject({ gameType: "Lotto", couponPrice: "3 zl" });
    expect(jackpot).toMatchObject({ gameType: "Lotto", jackpotValue: 12000000 });
    expect(highestWins).toMatchObject({ items: [{ gameType: "Lotto", amountFixed: 12000000 }] });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://developers.lotto.pl/api/open/v1/lotteries/info?gameType=Lotto",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ secret: "test-key" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://developers.lotto.pl/api/open/v1/lotteries/info/game-jackpot?gameType=Lotto",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ secret: "test-key" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "https://developers.lotto.pl/api/open/v1/lotteries/highest-wins?games=Lotto%2CMiniLotto&index=1&size=50&sort=winDateUtc&order=DESC",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ secret: "test-key" }),
      }),
    );
  });

  it("fetches dedicated prize payloads for special games", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "EuroJackpot", prizes: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "MultiMulti", prizes: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "Keno", prizes: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ gameType: "Szybkie600", prizes: [] }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const eurojackpot = await fetchLottoEurojackpotPrizes({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      drawSystemId: 101,
    });
    const multiMulti = await fetchLottoMultiMultiPrizes({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      drawSystemId: 102,
    });
    const keno = await fetchLottoKenoPrizes({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      drawSystemId: 103,
    });
    const szybkie600 = await fetchLottoSzybkie600Prizes({
      baseUrl: "https://developers.lotto.pl",
      apiKey: "test-key",
      drawSystemId: 104,
    });

    expect(eurojackpot).toMatchObject([{ gameType: "EuroJackpot" }]);
    expect(multiMulti).toMatchObject([{ gameType: "MultiMulti" }]);
    expect(keno).toMatchObject([{ gameType: "Keno" }]);
    expect(szybkie600).toMatchObject([{ gameType: "Szybkie600" }]);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://developers.lotto.pl/api/open/v1/lotteries/draw-prizes/eurojackpot/101",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://developers.lotto.pl/api/open/v1/lotteries/draw-prizes/multimulti/102",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "https://developers.lotto.pl/api/open/v1/lotteries/draw-prizes/keno/103",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "https://developers.lotto.pl/api/open/v1/lotteries/draw-prizes/szybkie600/104",
      expect.any(Object),
    );
  });
});
