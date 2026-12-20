import { warsawDate, warsawMidnight } from "./calendar";
import { needsHistory } from "./selection";
import { requestId } from "@/lib/requestId";
import { useState } from "react";
import { summarizePrizes, ticketPrize } from "./ticketPrizes";
import { TICKET_HISTORY_SIZE, type SavedTicket, type TicketDraw, type TicketGame } from "./ticketChecks";
import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type {
  DrawGame,
  DrawGameInfo,
  DrawHighestWin,
  DrawJackpotSnapshot,
  DrawResult,
  DrawStatsSnapshot,
  GeneratedSet,
  UserDrawJournalEntry,
  UserDrawFavorite,
  UserDrawTransaction,
  WalletSummary,
  DrawSyncJob,
  DrawGameSchedule,
  DrawImport,
  JournalEntryStatus,
  DrawCatalogItem,
  DrawLocation,
  DrawUserSubscription,
  DrawAiExplanationWithRelations,
} from "./types";

type DrawsQueryError = { message?: string } | null;
type DrawsQueryResponse<T> = { data: T | null; error: DrawsQueryError; count?: number | null };
type DrawsQuery<T = unknown> = PromiseLike<DrawsQueryResponse<T>> & {
  select: (columns?: string, options?: Record<string, unknown>) => DrawsQuery<T>;
  insert: (payload: unknown, options?: Record<string, unknown>) => DrawsQuery<T>;
  update: (payload: unknown, options?: Record<string, unknown>) => DrawsQuery<T>;
  upsert: (payload: unknown, options?: Record<string, unknown>) => DrawsQuery<T>;
  delete: (options?: Record<string, unknown>) => DrawsQuery<T>;
  order: (column: string, options?: Record<string, unknown>) => DrawsQuery<T>;
  range: (from: number, to: number) => DrawsQuery<T>;
  limit: (count: number, options?: { referencedTable: string }) => DrawsQuery<T>;
  eq: (column: string, value: unknown) => DrawsQuery<T>;
  in: (column: string, values: string[]) => DrawsQuery<T>;
  gt: (column: string, value: unknown) => DrawsQuery<T>;
  gte: (column: string, value: unknown) => DrawsQuery<T>;
  lt: (column: string, value: unknown) => DrawsQuery<T>;
  lte: (column: string, value: unknown) => DrawsQuery<T>;
  not: (column: string, operator: string, value: unknown) => DrawsQuery<T>;
  abortSignal: (signal: AbortSignal) => DrawsQuery<T>;
  single: () => Promise<DrawsQueryResponse<T>>;
  maybeSingle: () => Promise<DrawsQueryResponse<T>>;
};

function fromDraws<T = unknown>(table: string): DrawsQuery<T> {
  return supabase.from(table as never) as unknown as DrawsQuery<T>;
}

function rpcDraws<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<DrawsQueryResponse<T>> {
  return supabase.rpc(fn as never, args as never) as unknown as Promise<DrawsQueryResponse<T>>;
}

type SyncCurrentResponse = {
  status: string;
  totals: { created: number; updated: number; skipped: number; failed: number };
  results: Array<{
    game_id: string;
    game_name: string;
    game_key: string;
    job_id: string | null;
    status: string;
    created: number;
    updated: number;
    skipped: number;
    error: string | null;
  }>;
};

const CATALOG_STALE_MS = 5 * 60_000;
const RESULTS_STALE_MS = 60_000;
const RESULT_FIELDS =
  "id,game_id,draw_system_id,draw_date,main_numbers,special_numbers,synced_at,draw_result_reviews(reason)," +
  "draw_result_tiers(id,tier_code,tier_label,winners_count,prize_amount,currency,updated_at)";

const RESULT_COLUMNS = RESULT_FIELDS + ",source_type,source_ref,draw_games(name)";
// Starsze importy Eurojackpot zawierają też pola techniczne odpowiedzi.
const PRIZE_METADATA = new Set(["drawSystemId", "degree", "countWinners", "prizesValues"]);

type WithoutPayload<T> = Omit<T, "raw_payload">;

// ---- Games ----
export function useDrawGames() {
  return useQuery({
    queryKey: ["draws", "games"],
    staleTime: CATALOG_STALE_MS,
    queryFn: async () => {
      const { data, error } = await fromDraws<DrawGame[]>("draw_games").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

function reviewedResults<T extends DrawResult>(rows: T[], includePending = false) {
  return rows
    .filter((r) => includePending || !r.draw_result_reviews || r.draw_result_reviews.reason === "tiers")
    .map((r) => ({
      ...r,
      draw_result_tiers: r.draw_result_reviews
        ? []
        : r.draw_result_tiers?.filter((tier) => !PRIZE_METADATA.has(tier.tier_code)),
    }));
}

// ---- Results ----
export async function fetchLatestDrawPerGame() {
  type GameWithDraws = { name: string; draw_results: DrawResult[] };
  const order = { ascending: false, referencedTable: "draw_results" };
  const { data, error } = await fromDraws<GameWithDraws[]>("draw_games")
    .select("name,draw_results(" + RESULT_FIELDS + ")")
    .order("name")
    .order("draw_date", order)
    .order("id", order)
    .limit(1, { referencedTable: "draw_results" });
  if (error) throw error;
  const rows = (data ?? []).flatMap(({ name, draw_results }) =>
    draw_results.map((result) => ({ ...result, draw_games: { name } })),
  );
  return { data: reviewedResults(rows, true) };
}

export function useLatestDrawPerGame(enabled = true) {
  return useQuery({
    queryKey: ["draws", "results", "latest-per-game"],
    queryFn: fetchLatestDrawPerGame,
    staleTime: RESULTS_STALE_MS,
    enabled,
  });
}

export function useDrawResults(
  gameId?: string | null,
  limit = 50,
  offset = 0,
  dateFrom?: string | null,
  dateTo?: string | null,
  includePending = false,
  options: { enabled?: boolean; drawNumber?: number; gameIds?: string[] } = {},
) {
  const { drawNumber, gameIds, enabled = true } = options;
  return useQuery({
    queryKey: ["draws", "results", gameId, limit, offset, dateFrom, dateTo, includePending, drawNumber, gameIds],
    enabled,
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<DrawResult[]>(includePending ? "draw_results" : "qualified_draw_results")
        .select(RESULT_COLUMNS)
        .order("draw_date", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) q = q.eq("game_id", gameId);
      if (drawNumber != null) {
        q = q.eq("draw_system_id", drawNumber);
        // Numer może wystąpić w kilku grach. Wykorzystaj indeks (game_id, draw_system_id).
        if (!gameId && gameIds?.length) q = q.in("game_id", gameIds);
      }
      if (dateFrom) q = q.gte("draw_date", dateFrom);
      if (dateTo) q = q.lt("draw_date", dateTo);
      const { data, error } = await q;
      if (error) throw error;
      return { data: reviewedResults(data ?? [], includePending) };
    },
  });
}

// ---- Statistics ----
export function useDrawStatistics(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "statistics", gameId],
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await fromDraws<Omit<DrawStatsSnapshot, "summary_json">>("draw_stats_snapshots")
        .select(
          "id,game_id,snapshot_type,date_from,date_to,total_draws,frequency_main,frequency_special,hot_numbers,cold_numbers,computed_at,created_at,draw_review_count",
        )
        .eq("game_id", gameId)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!gameId,
  });
}

// ---- Generated Sets ----
export function useGeneratedSets(limit = 20, offset = 0) {
  return useQuery({
    queryKey: ["draws", "generated_sets", limit, offset],
    queryFn: async () => {
      const { data, error } = await fromDraws<GeneratedSet[]>("generated_sets")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + limit - 1);
      if (error) throw error;
      return data ?? [];
    },
  });
}

const HIT_FIELDS = "id,game_id,draw_date,draw_system_id,main_numbers,special_numbers,draw_result_reviews(reason)";
const TICKET_DRAW_FIELDS = HIT_FIELDS + ",draw_result_tiers(tier_code,prize_amount,currency)";
type GameWithResults = TicketGame & { draw_results: TicketDraw[] };

function recentDraws(gameIds: string[], fields: string, limit: number) {
  const order = { ascending: false, referencedTable: "draw_results" };
  return fromDraws<GameWithResults[]>("draw_games")
    .select(
      "id,key,name,main_numbers_count,main_numbers_count_min,main_numbers_min,main_numbers_max," +
        "special_numbers_count,special_numbers_min,special_numbers_max,draw_results(" +
        fields +
        ")",
    )
    .in("id", gameIds)
    .lte("draw_results.draw_date", "now")
    .order("draw_date", order)
    .order("id", order)
    .limit(limit, { referencedTable: "draw_results" });
}

export async function fetchTicketDraws(gameIds: string[]) {
  const { data, error } = await recentDraws(gameIds, TICKET_DRAW_FIELDS, TICKET_HISTORY_SIZE + 2).gt(
    "draw_results.draw_result_tiers.prize_amount",
    0,
  );
  if (error) throw error;
  return data ?? [];
}

export const COMPARISON_WINDOWS = [20, 50, 100] as const;

export async function fetchTicketComparison(owner: string, signal: AbortSignal) {
  const tickets: SavedTicket[] = [];
  let total: number | undefined;
  do {
    const { data, count, error } = await fromDraws<SavedTicket[]>("generated_sets")
      .select("id,game_id,created_at,main_numbers,special_numbers", { count: "exact" })
      .eq("user_id", owner)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(tickets.length, tickets.length + 499)
      .abortSignal(signal);
    if (error) throw error;
    if (!data || count == null || (total != null && count !== total) || (!data.length && count > 0))
      throw new Error("Lista kuponów zmieniła się podczas pobierania.");
    total = count;
    tickets.push(...data);
  } while (tickets.length < total);
  if (tickets.length !== total || new Set(tickets.map((t) => t.id)).size !== total)
    throw new Error("Niespójna lista kuponów.");
  if (!tickets.length) return { tickets, games: [] };
  const ids = [...new Set(tickets.map((t) => t.game_id))];
  const { data, error } = await recentDraws(ids, HIT_FIELDS, Math.max(...COMPARISON_WINDOWS)).abortSignal(signal);
  if (error) throw error;
  if (!data || data.length !== ids.length) throw new Error("Brak danych o grze.");
  return { tickets, games: data };
}

export function useTicketComparison(owner: string) {
  return useQuery({
    queryKey: ["draws", "generated_sets", "comparison", owner],
    queryFn: ({ signal }) => fetchTicketComparison(owner, signal),
    enabled: !!owner,
    retry: 1,
    gcTime: 0,
    refetchInterval: RESULTS_STALE_MS,
  });
}

export function useTicketDraws(ids: string[]) {
  const gameIds = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["draws", "results", "tickets", gameIds],
    queryFn: () => fetchTicketDraws(gameIds),
    enabled: gameIds.length > 0,
    refetchInterval: RESULTS_STALE_MS,
    refetchOnWindowFocus: true,
  });
}

export async function fetchTicketHistory(gameId: string, saved: string, latest: string, page: number) {
  // Najnowszy wynik jest widoczny nad historią. Zakotwiczenie chroni przed
  // przesunięciem strony po opublikowaniu następnego losowania.
  const start = 1 + page * TICKET_HISTORY_SIZE;
  const { data, error } = await fromDraws<TicketDraw[]>("draw_results")
    .select(TICKET_DRAW_FIELDS)
    .eq("game_id", gameId)
    .gt("draw_date", saved)
    .lte("draw_date", latest)
    .gt("draw_result_tiers.prize_amount", 0)
    .order("draw_date", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + TICKET_HISTORY_SIZE);
  if (error) throw error;
  return data ?? [];
}

export function useTicketHistory(ticket: GeneratedSet, latest: TicketDraw, page: number, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [
      "draws",
      "results",
      "ticket-history",
      ticket.game_id,
      ticket.created_at,
      latest.id,
      latest.draw_date,
      page,
    ],
    queryFn: () => fetchTicketHistory(ticket.game_id, ticket.created_at, latest.draw_date, page),
    refetchInterval: RESULTS_STALE_MS,
  });
}

// Podsumowanie od zapisu. Czytamy kolejne strony tylko na żądanie, bez zapisu liczb w kluczu zapytania.
export async function fetchTicketSummary(
  ticket: GeneratedSet,
  game: TicketGame,
  latest: TicketDraw,
  signal: AbortSignal,
) {
  let summary = summarizePrizes(ticket, game, []);
  let total: number | undefined;
  let offset = 0;
  do {
    const { data, error, count } = await fromDraws<TicketDraw[]>("draw_results")
      .select(TICKET_DRAW_FIELDS, { count: "exact" })
      .eq("game_id", game.id)
      .gt("draw_date", ticket.created_at)
      .lte("draw_date", latest.draw_date)
      .gt("draw_result_tiers.prize_amount", 0)
      .order("draw_date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + 499)
      .abortSignal(signal);
    if (error) throw error;
    if (
      !data?.length ||
      count == null ||
      (offset === 0 && data[0].id !== latest.id) ||
      (total != null && total !== count)
    )
      throw new Error("Historia losowań zmieniła się podczas pobierania.");
    total = count;
    summary = summarizePrizes(ticket, game, data, summary);
    offset += data.length;
  } while (offset < total);
  if (summary.total !== total) throw new Error("Niepełna historia losowań.");
  return summary;
}

export function useTicketSummary(ticket: GeneratedSet, game: TicketGame, draws: TicketDraw[], enabled: boolean) {
  const latest = draws[0];
  return useQuery({
    queryKey: [
      "draws",
      "results",
      "ticket-summary",
      ticket.id,
      ticket.updated_at,
      game.id,
      latest.id,
      latest.draw_date,
      // Uzupełnienie progów może zmienić sumę bez zmiany numeru ostatniego losowania.
      draws.map((draw) => ticketPrize(ticket, game, draw)),
    ],
    queryFn: ({ signal }) => fetchTicketSummary(ticket, game, latest, signal),
    enabled,
    retry: 1,
  });
}

export function useSetTicketAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, minHits }: { id: string; minHits: number }) => {
      // Czas włączenia nadaje PostgreSQL. Oba pola zmieniają się w jednym zapisie pod RLS.
      const { data, error } = await fromDraws<{ id: string }>("generated_sets")
        .update({ notify_min_hits: minHits || null, notify_from: minHits ? "now" : null })
        .eq("id", id)
        .select("id")
        .single();
      if (error || data?.id !== id) throw new Error("Nie udało się zmienić powiadomień.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "generated_sets"] }),
  });
}

export function useDeleteGeneratedSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await fromDraws("generated_sets").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "generated_sets"] }),
  });
}

export function useGenerateSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      game_id: string;
      mode?: string;
      sample_size?: number;
      numbers: { main: number[]; special: number[] };
    }) => {
      const sample = needsHistory(params.mode) ? params.sample_size : undefined;
      if (needsHistory(params.mode) && (!sample || !Number.isInteger(sample) || sample < 1 || sample > 200))
        throw new Error("Nieprawidłowa wielkość próby.");
      const user = (await supabase.auth.getUser()).data.user;
      if (!user) throw new Error("Brak aktywnej sesji.");
      const { data, error } = await fromDraws<GeneratedSet>("generated_sets")
        .insert({
          game_id: params.game_id,
          user_id: user.id,
          generation_mode: params.mode || "manual",
          main_numbers: params.numbers.main,
          special_numbers: params.numbers.special,
          filters_json: sample ? { sample_size: sample } : {},
          ai_used: false,
          disclaimer_shown: true,
        })
        .select()
        .single();
      if (error) throw error;
      return data as GeneratedSet;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "generated_sets"] }),
  });
}

export function useDrawAiConsent() {
  const [consent, setConsent] = useState(false);
  return { consent, setConsent };
}

export function useDrawAiExplanations(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "ai_explanations", gameId, limit],
    queryFn: async () => {
      let q = fromDraws<DrawAiExplanationWithRelations[]>("draw_ai_explanations")
        .select(
          "*, draw_games(name), draw_results(id, draw_date, draw_system_id, main_numbers, special_numbers, updated_at, draw_result_reviews(reason)), generated_sets(id, generation_mode, main_numbers, special_numbers)",
        )
        .order("created_at", { ascending: false })
        .limit(limit);

      if (gameId) q = q.eq("game_id", gameId);

      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCreateDrawAiExplanation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (input: { kind: "result" | "generated_set"; source_id: string; consent_given: boolean }) => {
      if (!input.consent_given) {
        throw new Error("AI wymaga wyraźnej zgody przed wysłaniem kontekstu.");
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const response = await fetch("/api/draws/ai/explanations", {
        method: "POST",
        headers: {
          "Idempotency-Key": requestId(),
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((payload as { error?: string }).error ?? "Nie udało się wygenerować wyjaśnienia AI.");
      }

      return payload as Record<string, unknown>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "ai_explanations"] });
    },
  });
}

// ---- Journal ----
export function useUserJournal(gameId?: string | null, status?: string | null) {
  return useQuery({
    queryKey: ["draws", "journal", gameId, status],
    queryFn: async () => {
      // PostgREST może ograniczyć odpowiedź poniżej rozmiaru żądanej strony.
      const entries: UserDrawJournalEntry[] = [];
      let total: number | null = null;
      do {
        let q = fromDraws<UserDrawJournalEntry[]>("user_draw_journal")
          .select("*", entries.length === 0 ? { count: "exact" } : {})
          .order("play_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(entries.length, entries.length + 499);
        if (gameId) q = q.eq("game_id", gameId);
        if (status) q = q.eq("status", status);
        const { data, error, count } = await q;
        if (error) throw error;
        total ??= count ?? null;
        if (!data?.length) break;
        entries.push(...data);
      } while (total != null && entries.length < total);
      return entries;
    },
  });
}

export function useCreateJournalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entry: {
      game_id: string;
      title: string;
      main_numbers: number[];
      special_numbers?: number[];
      ticket_id?: string;
      scan_draw?: string;
      play_date?: string;
      cost?: number;
      win_amount?: number;
      status?: JournalEntryStatus;
      notes?: string;
    }) => {
      const user = (await supabase.auth.getUser()).data.user;
      if (entry.ticket_id) {
        const { data: ticket, error: lookupError } = await fromDraws<SavedTicket>("generated_sets")
          .select("main_numbers,special_numbers")
          .eq("id", entry.ticket_id)
          .eq("game_id", entry.game_id)
          .eq("user_id", user!.id)
          .single();
        if (
          lookupError ||
          !ticket ||
          ticket.main_numbers.join(",") !== entry.main_numbers.join(",") ||
          ticket.special_numbers.join(",") !== (entry.special_numbers ?? []).join(",")
        )
          throw new Error("Zestaw nie pasuje do kuponu.");
      }
      const { data, error } = await fromDraws<UserDrawJournalEntry>("user_draw_journal")
        .insert({
          game_id: entry.game_id,
          user_id: user!.id,
          title: entry.title,
          main_numbers: entry.main_numbers,
          special_numbers: entry.special_numbers || [],
          play_date: entry.play_date || null,
          cost: entry.cost ?? null,
          win_amount: entry.win_amount ?? null,
          status: entry.status || "draft",
          notes: entry.notes || null,
          tags: entry.ticket_id ? ["ticket:" + entry.ticket_id] : entry.scan_draw ? ["scan:" + entry.scan_draw] : [],
        })
        .select()
        .single();
      if (error) throw error;
      return data as UserDrawJournalEntry;
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
        qc.invalidateQueries({ queryKey: ["draws", "wallet"] }),
      ]),
  });
}

export function useDeleteJournalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await fromDraws<{ id: string }>("user_draw_journal")
        .delete()
        .eq("id", id)
        .select("id")
        .single();
      if (error || data?.id !== id) throw new Error("Nie potwierdzono usunięcia gry.");
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
        qc.invalidateQueries({ queryKey: ["draws", "wallet"] }),
      ]),
  });
}

export function useComputeStatistics() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (gameId: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const response = await fetch("/api/draws/compute-statistics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          game_id: gameId,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((payload as { error?: string }).error ?? "Nie udało się przeliczyć statystyk.");
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "statistics"] }),
  });
}

export function useComputeAllStatistics() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await rpcDraws("compute_all_draw_statistics");
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "statistics"] }),
  });
}

// ---- Sync Jobs ----
export function useDrawSyncJobs(gameId?: string | null) {
  return useQuery({
    queryKey: ["draws", "sync_jobs", gameId],
    queryFn: async () => {
      let q = fromDraws<DrawSyncJob[]>("draw_sync_jobs")
        .select(
          "id,game_id,job_type,trigger_type,status,date_from,date_to,attempts_count,started_at,finished_at,error_message,records_created,records_updated,records_skipped,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(50);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---- Latest Results (dashboard) ----
export function useDrawLatestResults(gameId?: string | null, limit = 5) {
  return useQuery({
    queryKey: ["draws", "latest_results", gameId, limit],
    enabled: !!gameId,
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      const { data, error } = await fromDraws<(DrawResult & { draw_games?: { name: string } })[]>(
        "qualified_draw_results",
      )
        .select(RESULT_COLUMNS)
        .eq("game_id", gameId)
        .order("draw_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return reviewedResults(data ?? []);
    },
  });
}

// ---- Game Schedules ----
export function useDrawSchedules(gameId?: string | null) {
  return useQuery({
    queryKey: ["draws", "schedules", gameId],
    staleTime: CATALOG_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<DrawGameSchedule[]>("draw_game_schedules")
        .select("*")
        .eq("is_active", true)
        .order("day_of_week")
        .order("draw_time");
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDrawGameInfos() {
  return useQuery({
    queryKey: ["draws", "game_infos"],
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      const { data, error } = await fromDraws<WithoutPayload<DrawGameInfo>[]>("draw_game_infos").select(
        "game_id,external_game_type,coupon_price_text,draws_label,next_draw_at,closest_prize_value,closest_prize_pool_type,play_site_path,synced_at,created_at,updated_at",
      );
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDrawJackpotSnapshots(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "jackpots", gameId, limit],
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<WithoutPayload<DrawJackpotSnapshot>[]>("draw_jackpot_snapshots")
        .select("id,game_id,snapshot_at,next_draw_at,jackpot_value,jackpot_plus_value,source_ref,created_at")
        .order("snapshot_at", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDrawHighestWins(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "highest_wins", gameId, limit],
    staleTime: RESULTS_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<WithoutPayload<DrawHighestWin>[]>("draw_highest_wins")
        .select(
          "id,game_id,external_game_type,win_date_utc,amount_fixed,bonus,place,address,rank,source_ref,created_at",
        )
        .order("amount_fixed", { ascending: false, nullsFirst: false })
        .order("win_date_utc", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---- Import History ----
export function useDrawImports(limit = 20) {
  return useQuery({
    queryKey: ["draws", "imports", limit],
    queryFn: async () => {
      const { data, error } = await fromDraws<DrawImport[]>("draw_imports")
        .select(
          "id,user_id,game_id,import_type,file_name,storage_path,status,error_count,processed_count,started_at,finished_at,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Zapis części wyników może poprzedzać błąd importu lub przeliczenia statystyk.
const RESULT_QUERIES = ["results", "latest_results", "statistics", "gaps"];

function invalidateDrawQueries(qc: QueryClient, ...keys: string[]) {
  return qc.invalidateQueries({
    queryKey: ["draws"],
    predicate: ({ queryKey }) => typeof queryKey[1] === "string" && keys.includes(queryKey[1]),
  });
}

export function invalidateDrawImport(qc: QueryClient) {
  return invalidateDrawQueries(qc, "imports", ...RESULT_QUERIES);
}

// ---- Trigger Sync ----
export function useTriggerSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id: string; date_from?: string; date_to?: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const resp = await fetch("/api/draws/trigger-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji");
      return json as {
        job_id: string;
        status: string;
        created: number;
        updated: number;
        skipped: number;
        error?: string;
      };
    },
    onSettled: () => invalidateDrawQueries(qc, "sync_jobs", ...RESULT_QUERIES),
  });
}

export function useTriggerCurrentSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { date_from?: string; date_to?: string } = {}): Promise<SyncCurrentResponse> => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const resp = await fetch("/api/draws/sync-current", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:
          params?.date_from || params?.date_to
            ? JSON.stringify({ date_from: params.date_from, date_to: params.date_to })
            : undefined,
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji");
      return json as SyncCurrentResponse;
    },
    onSettled: () => invalidateDrawQueries(qc, "sync_jobs", ...RESULT_QUERIES),
  });
}

export function useTriggerPrizeSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string; date_from?: string; date_to?: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const resp = await fetch("/api/draws/sync-prizes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji wygranych");
      return json;
    },
    onSettled: () => invalidateDrawQueries(qc, "sync_jobs", "results", "latest_results"),
  });
}

export function useTriggerJackpotSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const resp = await fetch("/api/draws/sync-jackpots", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji kumulacji");
      return json;
    },
    onSettled: () => invalidateDrawQueries(qc, "sync_jobs", "game_infos", "jackpots"),
  });
}

export function useTriggerHighestWinsSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id?: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error("Brak aktywnej sesji użytkownika.");
      }

      const resp = await fetch("/api/draws/sync-highest-wins", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd synchronizacji największych wygranych");
      return json;
    },
    onSettled: () => invalidateDrawQueries(qc, "sync_jobs", "highest_wins"),
  });
}

// ---- Favorites ----
export function useUserFavorites() {
  return useQuery({
    queryKey: ["draws", "favorites"],
    queryFn: async () => {
      const { data, error } = await fromDraws<(UserDrawFavorite & { draw_games?: { name: string } })[]>(
        "user_draw_favorites",
      )
        .select("*, draw_games(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAddFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      game_id: string;
      main_numbers: number[];
      special_numbers?: number[];
      label?: string;
    }) => {
      const user = (await supabase.auth.getUser()).data.user;
      const { data, error } = await fromDraws<UserDrawFavorite>("user_draw_favorites")
        .insert({
          game_id: params.game_id,
          user_id: user!.id,
          label: params.label || null,
          main_numbers: params.main_numbers,
          special_numbers: params.special_numbers || [],
        })
        .select()
        .single();
      if (error) throw error;
      return data as UserDrawFavorite;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "favorites"] }),
  });
}

export function useDeleteFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await fromDraws("user_draw_favorites").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "favorites"] }),
  });
}

// ---- Wallet / Transactions ----
export function useUserTransactions(limit = 10, offset = 0) {
  return useQuery({
    queryKey: ["draws", "transactions", limit, offset],
    queryFn: async () => {
      const rows: UserDrawTransaction[] = [];
      let total: number;
      do {
        const { data, error, count } = await fromDraws<UserDrawTransaction[]>("user_draw_transactions")
          .select("*", { count: "exact" })
          .in("category", ["deposit", "withdrawal"])
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset + rows.length, offset + limit - 1);
        if (error || count == null || !data || (!data.length && offset + rows.length < count))
          throw new Error("Nie udało się pobrać historii transakcji.");
        total = count;
        rows.push(...data);
      } while (rows.length < limit && offset + rows.length < total);
      return { rows, total };
    },
  });
}

export function useCreateUserTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      amount: number;
      category: "deposit" | "withdrawal";
      title?: string;
      description?: string;
    }) => {
      const user = (await supabase.auth.getUser()).data.user;
      const { data, error } = await fromDraws<UserDrawTransaction>("user_draw_transactions")
        .insert({
          user_id: user!.id,
          amount: params.amount,
          type: params.category,
          category: params.category,
          title: params.title || null,
          description: params.description || null,
        })
        .select()
        .single();
      if (error) throw error;
      return data as UserDrawTransaction;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "transactions"] });
      qc.invalidateQueries({ queryKey: ["draws", "wallet"] });
    },
  });
}

export function useDeleteUserTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await fromDraws<{ id: string }>("user_draw_transactions")
        .delete()
        .eq("id", id)
        .select("id")
        .single();
      if (error || data?.id !== id) throw new Error("Nie potwierdzono usunięcia transakcji.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "transactions"] });
      qc.invalidateQueries({ queryKey: ["draws", "wallet"] });
    },
  });
}

export function useCheckGaps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Brak aktywnej sesji użytkownika.");
      const resp = await fetch("/api/draws/check-gaps", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd sprawdzania luk");
      return json as {
        games: Array<{
          game_id: string;
          game_name: string;
          first_date: string | null;
          last_date: string | null;
          total_draws: number;
          schedule_count: number | null;
          gap_days: number | null;
          missing_draws: number | null;
          last_missing: string | null;
          last_expected: string | null;
          is_interval: boolean | null;
        }>;
      };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "gaps"] }),
  });
}

export function useWalletSummary() {
  return useQuery({
    queryKey: ["draws", "wallet"],
    queryFn: async (): Promise<WalletSummary> => {
      const { data, error } = await rpcDraws<WalletSummary>("draw_wallet_summary");
      if (error || !data) throw error ?? new Error("Brak salda");
      return data;
    },
  });
}

export function useCheckDrawSet(id: string, favorite: boolean) {
  return useQuery({
    queryKey: ["draws", "check", id, favorite],
    enabled: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpcDraws<{
        total: number;
        first: string | null;
        last: string | null;
        counts: Record<string, number>;
      }>("check_draw_set", { p_id: id, p_favorite: favorite });
      if (error || !data) throw error ?? new Error("Brak zestawu");
      return data;
    },
  });
}

// ---- Catalog / Locations ----
export function useDrawCatalog(type?: string | null) {
  return useQuery({
    queryKey: ["draws", "catalog", type],
    staleTime: CATALOG_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<WithoutPayload<DrawCatalogItem>[]>("draw_catalog_items")
        .select(
          "id,catalog_type,external_id,name,description,price,status,highest_win,image_url,date_release,date_sales_end,source_ref,created_at,updated_at",
        )
        .order("name");
      if (type) q = q.eq("catalog_type", type);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDrawLocations(city?: string | null) {
  return useQuery({
    queryKey: ["draws", "locations", city],
    staleTime: CATALOG_STALE_MS,
    queryFn: async () => {
      let q = fromDraws<WithoutPayload<DrawLocation>[]>("draw_locations")
        .select(
          "id,location_type,name,address,city,zip_code,phone,email,gps_lat,gps_lng,opening_hours,source_ref,created_at,updated_at",
        )
        .order("city")
        .order("name");
      if (city) q = q.eq("city", city);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---- Subscriptions ----
export function useDrawSubscription(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "subscription", gameId],
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await fromDraws<DrawUserSubscription>("draw_user_subscriptions")
        .select("*")
        .eq("game_id", gameId)
        .maybeSingle();
      if (error) throw error;
      return data as DrawUserSubscription | null;
    },
    enabled: !!gameId,
  });
}

export function useToggleDrawSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { game_id: string; notify_new_results: boolean; notify_jackpots?: boolean }) => {
      const user = (await supabase.auth.getUser()).data.user;
      if (!user?.id) throw new Error("Brak zalogowanego użytkownika");
      const { data, error } = await supabase
        .from("draw_user_subscriptions")
        .upsert({ ...params, user_id: user.id }, { onConflict: "user_id,game_id" })
        .select("id")
        .single();
      if (error) throw error;
      if (!data?.id) throw new Error("Nie potwierdzono zapisu subskrypcji.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "subscription"] }),
  });
}

export function useDrawDay(game: string, day: string) {
  return useQuery({
    queryKey: ["draws", "results", "scan", game, day],
    enabled: !!game && /^\d{4}-\d{2}-\d{2}$/.test(day),
    refetchInterval: (query) => (query.state.data?.length && day < warsawDate(new Date()) ? false : 60000),
    queryFn: async () => {
      const start = new Date(day);
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 1);
      const { data, error, count } = await fromDraws<TicketDraw[]>("qualified_draw_results")
        .select(HIT_FIELDS, { count: "exact" })
        .eq("game_id", game)
        .gte("draw_date", warsawMidnight(start))
        .lt("draw_date", warsawMidnight(end))
        .order("draw_date")
        .limit(500);
      if (error || count == null || data?.length !== count) throw Error("Niepełne wyniki");
      return data;
    },
  });
}

export function useFollowedGames(owner: string) {
  return useQuery({
    queryKey: ["draws", "subscription", "player", owner],
    queryFn: async () => {
      const { data, error } = await fromDraws<DrawUserSubscription[]>("draw_user_subscriptions")
        .select("game_id,notify_new_results,notify_jackpots")
        .eq("user_id", owner);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePlayerUpdates(ids: string[]) {
  const games = [...ids].sort();
  return useQuery({
    queryKey: ["draws", "results", "player", games],
    enabled: games.length > 0,
    refetchInterval: 60000,
    queryFn: async () => {
      type Update = {
        id: string;
        draw_results: TicketDraw[];
        draw_jackpot_snapshots: Pick<DrawJackpotSnapshot, "jackpot_value" | "next_draw_at" | "snapshot_at">[];
      };
      const { data, error } = await fromDraws<Update[]>("draw_games")
        .select("id,draw_results(" + HIT_FIELDS + "),draw_jackpot_snapshots(jackpot_value,next_draw_at,snapshot_at)")
        .in("id", games)
        .lte("draw_results.draw_date", "now")
        .order("draw_date", { ascending: false, referencedTable: "draw_results" })
        .limit(1, { referencedTable: "draw_results" })
        .order("snapshot_at", { ascending: false, referencedTable: "draw_jackpot_snapshots" })
        .limit(1, { referencedTable: "draw_jackpot_snapshots" });
      if (error) throw error;
      return data ?? [];
    },
  });
}
