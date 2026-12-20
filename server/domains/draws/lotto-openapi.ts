export type LottoApiGameType =
  | "Lotto"
  | "LottoPlus"
  | "EuroJackpot"
  | "MultiMulti"
  | "MiniLotto"
  | "Kaskada"
  | "Keno"
  | "EkstraPensja"
  | "EkstraPremia"
  | "Szybkie600"
  | "ZakladySpecjalne";

export type LottoDrawResultItem = {
  drawSystemId?: number;
  drawDate?: string;
  gameType?: string;
  resultsJson?: number[];
  specialResults?: number[];
};

export type LottoDrawResultGroup = {
  drawSystemId?: number;
  drawDate?: string;
  gameType?: string;
  multiplierValue?: number;
  results?: LottoDrawResultItem[];
  showSpecialResults?: boolean;
  isNewEuroJackpotDraw?: boolean;
};

export type LottoDrawResultsPage = {
  code?: number;
  message?: string;
  showMorePossible?: boolean;
  totalRows?: number;
  items?: LottoDrawResultGroup[];
  meta?: unknown;
};

export type LottoPrizeModel = {
  prize?: number | null;
  prizeValue?: number | null;
};

export type LottoGenericPrizesResponseItem = {
  drawDate?: string;
  drawSystemId?: number;
  gameType?: string;
  prizesEmpty?: boolean;
  prizes?: Record<string, LottoPrizeModel> | null;
};

export type LottoGameInfoResponse = {
  gameType?: string;
  couponPrice?: string | null;
  draws?: string | null;
  nextDrawDate?: string | null;
  closestPrizeValue?: number | null;
  closestPrizePoolType?: string | null;
  playSitePath?: string | null;
  [key: string]: unknown;
};

export type LottoGameJackpotResponse = {
  gameType?: string;
  jackpotValue?: number | null;
  jackpotPlusValue?: number | null;
  closestDraw?: string | null;
  nextDrawDate?: string | null;
  [key: string]: unknown;
};

export type LottoHighestWinsResponseItem = {
  gameType?: string;
  amountFixed?: number | null;
  bonus?: number | null;
  winDateUtc?: string | null;
  [key: string]: unknown;
};

export type LottoHighestWinsResponse = {
  items?: LottoHighestWinsResponseItem[];
  totalRows?: number;
  [key: string]: unknown;
};

export type LottoPrizeResponse = {
  gameType?: string;
  drawSystemId?: number;
  prizesEmpty?: boolean;
  prizes?: unknown;
  prizesValues?: unknown;
  [key: string]: unknown;
};

export type LottoEurojackpotPrizeResponse = LottoPrizeResponse;
export type LottoMultiMultiPrizeResponse = LottoPrizeResponse;
export type LottoKenoPrizeResponse = LottoPrizeResponse;
export type LottoSzybkie600PrizeResponse = LottoPrizeResponse;

function normalizeNullableArray<T>(data: T | T[] | null): T[] | null {
  if (!data) {
    return null;
  }

  return Array.isArray(data) ? data : [data];
}

class LottoApiError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;

  constructor(status: number, message: string, retryAfterMs: number | null = null) {
    super(message);
    this.name = "LottoApiError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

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

const LOTTO_GENERIC_PRIZE_GAME_TYPES = new Set<LottoApiGameType>([
  "Lotto",
  "LottoPlus",
  "MiniLotto",
  "Kaskada",
  "EkstraPensja",
  "EkstraPremia",
  "ZakladySpecjalne",
]);

function joinUrl(baseUrl: string, path: string): string {
  return new URL(path, baseUrl).toString();
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timeoutId);
      reject(signal?.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError"));
    }

    if (signal?.aborted) {
      onAbort();
      return;
    }

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const dateMs = Date.parse(value);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }

  return null;
}

export function getLottoApiGameType(drawGameKey: string): LottoApiGameType | null {
  return LOTTO_API_GAME_TYPE_BY_DRAW_KEY[drawGameKey] ?? null;
}

export function supportsLottoGenericPrizes(gameType: LottoApiGameType): boolean {
  return LOTTO_GENERIC_PRIZE_GAME_TYPES.has(gameType);
}

export function buildLottoDrawResultsUrl(
  baseUrl: string,
  gameType: LottoApiGameType,
  drawDateIso: string,
  index = 1,
  size = 100,
): string {
  const url = new URL(joinUrl(baseUrl, "/api/open/v1/lotteries/draw-results/by-date-per-game"));
  url.searchParams.set("gameType", gameType);
  url.searchParams.set("drawDate", drawDateIso);
  url.searchParams.set("index", String(index));
  url.searchParams.set("size", String(size));
  url.searchParams.set("sort", "drawDate");
  url.searchParams.set("order", "DESC");
  return url.toString();
}

export function buildLottoGenericPrizesUrl(
  baseUrl: string,
  drawType: Exclude<LottoApiGameType, "EuroJackpot" | "MultiMulti" | "Keno" | "Szybkie600">,
  drawSystemId: number,
): string {
  // API wymaga CamelCase w ścieżce (np. "Lotto", "MiniLotto") — lowercase zwraca [].
  return joinUrl(baseUrl, `/api/open/v1/lotteries/draw-prizes/${drawType}/${drawSystemId}`);
}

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

function buildLottoSpecialPrizesUrl(
  baseUrl: string,
  pathSegment: "eurojackpot" | "multimulti" | "keno" | "szybkie600",
  drawSystemId: number,
): string {
  return joinUrl(baseUrl, `/api/open/v1/lotteries/draw-prizes/${pathSegment}/${drawSystemId}`);
}

async function requestJson<T>(url: string, apiKey: string, signal?: AbortSignal): Promise<T | null> {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      secret: apiKey,
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
    redirect: "error",
  });

  if (!response.ok) await response.body?.cancel().catch(() => {});
  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new LottoApiError(
      response.status,
      `LOTTO API ${response.status}`,
      parseRetryAfterMs(response.headers.get("retry-after")),
    );
  }

  return (await response.json()) as T;
}

async function requestJsonWithRetry<T>(
  url: string,
  apiKey: string,
  signal?: AbortSignal,
  attempts = 3,
): Promise<T | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await requestJson<T>(url, apiKey, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (
        attempt === attempts - 1 ||
        !(error instanceof LottoApiError) ||
        ![429, 502, 503, 504].includes(error.status) ||
        (error.retryAfterMs ?? 0) > 30000
      ) {
        throw error;
      }

      await sleep(error.retryAfterMs ?? 1000 * (attempt + 1), signal);
    }
  }

  return null;
}

export async function fetchLottoDrawResultsForDate(params: {
  baseUrl: string;
  apiKey: string;
  gameType: LottoApiGameType;
  drawDateIso: string;
  signal?: AbortSignal;
  pageSize?: number;
}): Promise<LottoDrawResultGroup[]> {
  // Keno i Szybkie 600 przekraczają 250 losowań dziennie. Pobierz dzień jednym żądaniem, jeśli serwer na to pozwala.
  const pageSize = params.pageSize ?? (params.gameType === "Keno" || params.gameType === "Szybkie600" ? 500 : 100);
  const results: LottoDrawResultGroup[] = [];
  let expected: number | undefined;
  for (let index = 1; ; index++) {
    if (index > 1000) throw new Error("Przekroczono limit stron wyników.");
    const url = buildLottoDrawResultsUrl(params.baseUrl, params.gameType, params.drawDateIso, index, pageSize);
    const page = await requestJsonWithRetry<LottoDrawResultsPage>(url, params.apiKey, params.signal);
    if (page === null && index === 1) return []; // 404 w dniu bez losowania.
    if (!Array.isArray(page?.items)) throw new Error("Brak listy wyników w odpowiedzi.");
    if (page.totalRows != null) {
      if (
        !Number.isSafeInteger(page.totalRows) ||
        page.totalRows < 0 ||
        (expected != null && expected !== page.totalRows)
      )
        throw new Error("Niespójna liczba wyników.");
      expected = page.totalRows;
    }
    const items = page.items;
    results.push(...items);
    if (expected != null) {
      // Dla par gier wspólny numer losowania może dać dwa elementy przy totalRows=1.
      const count = ["Lotto", "LottoPlus", "EkstraPensja", "EkstraPremia"].includes(params.gameType)
        ? new Set(results.map((item, i) => item.drawSystemId ?? item.results?.[0]?.drawSystemId ?? "missing:" + i)).size
        : results.length;
      if (count === expected || results.length === expected) break;
      if (count > expected || !items.length) throw new Error("Niepełna lub niespójna strona wyników.");
    } else if (!page.showMorePossible) break;
    if (!items.length) throw new Error("Pusta strona wyników.");
  }

  return results;
}

export async function fetchLottoGenericPrizes(params: {
  baseUrl: string;
  apiKey: string;
  drawType: Exclude<LottoApiGameType, "EuroJackpot" | "MultiMulti" | "Keno" | "Szybkie600">;
  drawSystemId: number;
  signal?: AbortSignal;
}): Promise<LottoGenericPrizesResponseItem[] | null> {
  const url = buildLottoGenericPrizesUrl(params.baseUrl, params.drawType, params.drawSystemId);
  const data = await requestJsonWithRetry<LottoGenericPrizesResponseItem[] | LottoGenericPrizesResponseItem>(
    url,
    params.apiKey,
    params.signal,
  );

  if (!data) {
    return null;
  }

  return Array.isArray(data) ? data : [data];
}

export async function fetchLottoGameInfo(params: {
  baseUrl: string;
  apiKey: string;
  gameType: LottoApiGameType;
  signal?: AbortSignal;
}): Promise<LottoGameInfoResponse | null> {
  const url = new URL(joinUrl(params.baseUrl, "/api/open/v1/lotteries/info"));
  url.searchParams.set("gameType", params.gameType);
  return requestJsonWithRetry<LottoGameInfoResponse>(url.toString(), params.apiKey, params.signal);
}

export async function fetchLottoGameJackpot(params: {
  baseUrl: string;
  apiKey: string;
  gameType: LottoApiGameType;
  signal?: AbortSignal;
}): Promise<LottoGameJackpotResponse | null> {
  return requestJsonWithRetry<LottoGameJackpotResponse>(
    buildLottoGameJackpotUrl(params.baseUrl, params.gameType),
    params.apiKey,
    params.signal,
  );
}

export async function fetchLottoHighestWins(params: {
  baseUrl: string;
  apiKey: string;
  games: LottoApiGameType[];
  signal?: AbortSignal;
}): Promise<LottoHighestWinsResponse | null> {
  return requestJsonWithRetry<LottoHighestWinsResponse>(
    buildLottoHighestWinsUrl(params.baseUrl, params.games),
    params.apiKey,
    params.signal,
  );
}

export async function fetchLottoEurojackpotPrizes(params: {
  baseUrl: string;
  apiKey: string;
  drawSystemId: number;
  signal?: AbortSignal;
}): Promise<LottoEurojackpotPrizeResponse[] | null> {
  const data = await requestJsonWithRetry<LottoEurojackpotPrizeResponse | LottoEurojackpotPrizeResponse[]>(
    buildLottoSpecialPrizesUrl(params.baseUrl, "eurojackpot", params.drawSystemId),
    params.apiKey,
    params.signal,
  );
  return normalizeNullableArray(data);
}

export async function fetchLottoMultiMultiPrizes(params: {
  baseUrl: string;
  apiKey: string;
  drawSystemId: number;
  signal?: AbortSignal;
}): Promise<LottoMultiMultiPrizeResponse[] | null> {
  const data = await requestJsonWithRetry<LottoMultiMultiPrizeResponse | LottoMultiMultiPrizeResponse[]>(
    buildLottoSpecialPrizesUrl(params.baseUrl, "multimulti", params.drawSystemId),
    params.apiKey,
    params.signal,
  );
  return normalizeNullableArray(data);
}

export async function fetchLottoKenoPrizes(params: {
  baseUrl: string;
  apiKey: string;
  drawSystemId: number;
  signal?: AbortSignal;
}): Promise<LottoKenoPrizeResponse[] | null> {
  const data = await requestJsonWithRetry<LottoKenoPrizeResponse | LottoKenoPrizeResponse[]>(
    buildLottoSpecialPrizesUrl(params.baseUrl, "keno", params.drawSystemId),
    params.apiKey,
    params.signal,
  );
  return normalizeNullableArray(data);
}

export async function fetchLottoSzybkie600Prizes(params: {
  baseUrl: string;
  apiKey: string;
  drawSystemId: number;
  signal?: AbortSignal;
}): Promise<LottoSzybkie600PrizeResponse[] | null> {
  const data = await requestJsonWithRetry<LottoSzybkie600PrizeResponse | LottoSzybkie600PrizeResponse[]>(
    buildLottoSpecialPrizesUrl(params.baseUrl, "szybkie600", params.drawSystemId),
    params.apiKey,
    params.signal,
  );
  return normalizeNullableArray(data);
}
