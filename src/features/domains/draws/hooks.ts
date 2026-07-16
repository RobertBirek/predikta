import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
  limit: (count: number) => DrawsQuery<T>;
  eq: (column: string, value: unknown) => DrawsQuery<T>;
  gte: (column: string, value: unknown) => DrawsQuery<T>;
  lte: (column: string, value: unknown) => DrawsQuery<T>;
  not: (column: string, operator: string, value: unknown) => DrawsQuery<T>;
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

type WalletJournalRow = { cost: number | null; win_amount: number | null };
type WalletTransactionRow = { amount: number | null; category: string | null };

// ---- Games ----
export function useDrawGames() {
  return useQuery({
    queryKey: ["draws", "games"],
    queryFn: async () => {
      const { data, error } = await fromDraws<DrawGame[]>("draw_games").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---- Results ----
export function useDrawResults(
  gameId?: string | null,
  limit = 50,
  offset = 0,
  dateFrom?: string | null,
  dateTo?: string | null,
) {
  return useQuery({
    queryKey: ["draws", "results", gameId, limit, offset, dateFrom, dateTo],
    queryFn: async () => {
      let q = fromDraws<DrawResult[]>("draw_results")
        .select("*, draw_result_tiers(*), draw_games(name)")
        .order("draw_date", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) q = q.eq("game_id", gameId);
      if (dateFrom) q = q.gte("draw_date", dateFrom);
      if (dateTo) q = q.lte("draw_date", dateTo);
      const { data, error } = await q;
      if (error) throw error;
      return { data: data ?? [] };
    },
  });
}

// ---- Statistics ----
export function useDrawStatistics(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "statistics", gameId],
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await fromDraws<DrawStatsSnapshot>("draw_stats_snapshots")
        .select("*")
        .eq("game_id", gameId)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as DrawStatsSnapshot | null;
    },
    enabled: !!gameId,
  });
}

// ---- Generated Sets ----
export function useGeneratedSets(limit = 20) {
  return useQuery({
    queryKey: ["draws", "generated_sets", limit],
    queryFn: async () => {
      const { data, error } = await fromDraws<GeneratedSet[]>("generated_sets")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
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
    mutationFn: async (params: { game_id: string; mode?: string; numbers: { main: number[]; special: number[] } }) => {
      const user = (await supabase.auth.getUser()).data.user;
      const { data, error } = await fromDraws<GeneratedSet>("generated_sets")
        .insert({
          game_id: params.game_id,
          user_id: user!.id,
          generation_mode: params.mode || "random",
          main_numbers: params.numbers.main,
          special_numbers: params.numbers.special,
          filters_json: {},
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

const DRAW_AI_CONSENT_KEY = "predikta.draws.ai.consent";

export function useDrawAiConsent() {
  const [consent, setConsent] = useState(() => {
    try {
      return localStorage.getItem(DRAW_AI_CONSENT_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(DRAW_AI_CONSENT_KEY, consent ? "true" : "false");
    } catch {
      // ignore storage failures in privacy-restricted environments
    }
  }, [consent]);

  return { consent, setConsent };
}

export function useDrawAiExplanations(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "ai_explanations", gameId, limit],
    queryFn: async () => {
      let q = fromDraws<DrawAiExplanationWithRelations[]>("draw_ai_explanations")
        .select(
          "*, draw_games(name), draw_results(id, draw_date, draw_system_id, main_numbers, special_numbers), generated_sets(id, generation_mode, main_numbers, special_numbers)",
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
      let q = fromDraws<UserDrawJournalEntry[]>("user_draw_journal")
        .select("*")
        .order("play_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (gameId) q = q.eq("game_id", gameId);
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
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
      play_date?: string;
      cost?: number;
      win_amount?: number;
      status?: JournalEntryStatus;
      notes?: string;
    }) => {
      const user = (await supabase.auth.getUser()).data.user;
      const { data, error } = await fromDraws<UserDrawJournalEntry>("user_draw_journal")
        .insert({
          game_id: entry.game_id,
          user_id: user!.id,
          title: entry.title,
          main_numbers: entry.main_numbers,
          special_numbers: entry.special_numbers || [],
          play_date: entry.play_date || null,
          cost: entry.cost || null,
          win_amount: entry.win_amount || null,
          status: entry.status || "draft",
          notes: entry.notes || null,
          tags: [],
        })
        .select()
        .single();
      if (error) throw error;
      return data as UserDrawJournalEntry;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
  });
}

export function useDeleteJournalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await fromDraws("user_draw_journal").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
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
        .select("*")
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
    queryFn: async () => {
      let q = fromDraws<(DrawResult & { draw_games?: { name: string } })[]>("draw_results")
        .select("*, draw_games(name), draw_result_tiers(*)")
        .order("draw_date", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---- Game Schedules ----
export function useDrawSchedules(gameId?: string | null) {
  return useQuery({
    queryKey: ["draws", "schedules", gameId],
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
    queryFn: async () => {
      const { data, error } = await fromDraws<DrawGameInfo[]>("draw_game_infos").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDrawJackpotSnapshots(gameId?: string | null, limit = 20) {
  return useQuery({
    queryKey: ["draws", "jackpots", gameId, limit],
    queryFn: async () => {
      let q = fromDraws<DrawJackpotSnapshot[]>("draw_jackpot_snapshots")
        .select("*")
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
    queryFn: async () => {
      let q = fromDraws<DrawHighestWin[]>("draw_highest_wins")
        .select("*")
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
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
  });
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "results"] });
      qc.invalidateQueries({ queryKey: ["draws", "statistics"] });
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "results"] });
      qc.invalidateQueries({ queryKey: ["draws", "statistics"] });
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "results"] });
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "game_infos"] });
      qc.invalidateQueries({ queryKey: ["draws", "jackpots"] });
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["draws", "sync_jobs"] });
      qc.invalidateQueries({ queryKey: ["draws", "highest_wins"] });
    },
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
export function useUserTransactions(limit = 50) {
  return useQuery({
    queryKey: ["draws", "transactions", limit],
    queryFn: async () => {
      const { data, error } = await fromDraws<UserDrawTransaction[]>("user_draw_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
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
      const { error } = await fromDraws("user_draw_transactions").delete().eq("id", id);
      if (error) throw error;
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
          schedule_count: number;
          gap_days: number;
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
      const { data: journals, error: journalErr } = await fromDraws<WalletJournalRow[]>("user_draw_journal")
        .select("cost,win_amount")
        .not("status", "eq", "draft");
      if (journalErr) throw journalErr;

      const { data: transactions, error: txErr } =
        await fromDraws<WalletTransactionRow[]>("user_draw_transactions").select("amount,category");
      if (txErr) throw txErr;

      const totalCosts = (journals ?? []).reduce((sum, journal) => sum + (journal.cost ?? 0), 0);
      const totalWinnings = (journals ?? []).reduce((sum, journal) => sum + (journal.win_amount ?? 0), 0);
      const totalDeposits = (transactions ?? []).reduce(
        (sum, transaction) => sum + (transaction.category === "deposit" ? (transaction.amount ?? 0) : 0),
        0,
      );
      const totalWithdrawals = (transactions ?? []).reduce(
        (sum, transaction) => sum + (transaction.category === "withdrawal" ? (transaction.amount ?? 0) : 0),
        0,
      );
      const balance = totalDeposits - totalWithdrawals - totalCosts + totalWinnings;
      const netReturn = totalWinnings - totalCosts;
      const roi = totalCosts > 0 ? (netReturn / totalCosts) * 100 : null;
      const playedCount = (journals ?? []).length;
      const wonCount = (journals ?? []).filter((journal) => (journal.win_amount ?? 0) > 0).length;

      return { totalDeposits, totalWithdrawals, totalCosts, totalWinnings, balance, roi, playedCount, wonCount };
    },
  });
}

// ---- Catalog / Locations ----
export function useDrawCatalog(type?: string | null) {
  return useQuery({
    queryKey: ["draws", "catalog", type],
    queryFn: async () => {
      let q = fromDraws<DrawCatalogItem[]>("draw_catalog_items").select("*").order("name");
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
    queryFn: async () => {
      let q = fromDraws<DrawLocation[]>("draw_locations").select("*").order("city").order("name");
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
      const existing = await fromDraws<{ id: string }>("draw_user_subscriptions")
        .select("id")
        .eq("user_id", user.id)
        .eq("game_id", params.game_id)
        .maybeSingle();
      if (existing?.data) {
        const { error } = await fromDraws("draw_user_subscriptions")
          .update({ notify_new_results: params.notify_new_results, notify_jackpots: params.notify_jackpots ?? false })
          .eq("id", existing.data.id);
        if (error) throw error;
      } else {
        const { error } = await fromDraws("draw_user_subscriptions").insert({
          user_id: user.id,
          game_id: params.game_id,
          notify_new_results: params.notify_new_results,
          notify_jackpots: params.notify_jackpots ?? false,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "subscription"] }),
  });
}
