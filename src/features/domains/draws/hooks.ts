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

// ---- Games ----
export function useDrawGames() {
  return useQuery({
    queryKey: ["draws", "games"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("draw_games" as any) as any).select("*").order("name");
      if (error) throw error;
      return data as DrawGame[];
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
      let q = (supabase.from("draw_results" as any) as any)
        .select("*, draw_result_tiers(*), draw_games(name)")
        .order("draw_date", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) q = q.eq("game_id", gameId);
      if (dateFrom) q = q.gte("draw_date", dateFrom);
      if (dateTo) q = q.lte("draw_date", dateTo);
      const { data, error } = await q;
      if (error) throw error;
      return { data: data as DrawResult[] };
    },
  });
}

// ---- Statistics ----
export function useDrawStatistics(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "statistics", gameId],
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await (supabase.from("draw_stats_snapshots" as any) as any)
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
      const { data, error } = await (supabase.from("generated_sets" as any) as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as GeneratedSet[];
    },
  });
}

export function useDeleteGeneratedSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.from("generated_sets" as any) as any).delete().eq("id", id);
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
      const { data, error } = await (supabase.from("generated_sets" as any) as any)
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
      let q = (supabase.from("draw_ai_explanations" as any) as any)
        .select(
          "*, draw_games(name), draw_results(id, draw_date, draw_system_id, main_numbers, special_numbers), generated_sets(id, generation_mode, main_numbers, special_numbers)",
        )
        .order("created_at", { ascending: false })
        .limit(limit);

      if (gameId) q = q.eq("game_id", gameId);

      const { data, error } = await q;
      if (error) throw error;
      return data as DrawAiExplanationWithRelations[];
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
      let q = (supabase.from("user_draw_journal" as any) as any)
        .select("*")
        .order("play_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (gameId) q = q.eq("game_id", gameId);
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return data as UserDrawJournalEntry[];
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
      const { data, error } = await (supabase.from("user_draw_journal" as any) as any)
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
      const { error } = await (supabase.from("user_draw_journal" as any) as any).delete().eq("id", id);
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
      const { error } = await (supabase.rpc as any)("compute_all_draw_statistics");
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
      let q = (supabase.from("draw_sync_jobs" as any) as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawSyncJob[];
    },
  });
}

// ---- Latest Results (dashboard) ----
export function useDrawLatestResults(gameId?: string | null, limit = 5) {
  return useQuery({
    queryKey: ["draws", "latest_results", gameId, limit],
    queryFn: async () => {
      let q = (supabase.from("draw_results" as any) as any)
        .select("*, draw_games(name), draw_result_tiers(*)")
        .order("draw_date", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as (DrawResult & { draw_games?: { name: string } })[];
    },
  });
}

// ---- Game Schedules ----
export function useDrawSchedules(gameId?: string | null) {
  return useQuery({
    queryKey: ["draws", "schedules", gameId],
    queryFn: async () => {
      let q = (supabase.from("draw_game_schedules" as any) as any)
        .select("*")
        .eq("is_active", true)
        .order("day_of_week")
        .order("draw_time");
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawGameSchedule[];
    },
  });
}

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
        .order("amount_fixed", { ascending: false, nullsFirst: false })
        .order("win_date_utc", { ascending: false })
        .limit(limit);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawHighestWin[];
    },
  });
}

// ---- Import History ----
export function useDrawImports(limit = 20) {
  return useQuery({
    queryKey: ["draws", "imports", limit],
    queryFn: async () => {
      const { data, error } = await (supabase.from("draw_imports" as any) as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as DrawImport[];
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
    mutationFn: async (params: { date_from?: string; date_to?: string } = {}): Promise<any> => {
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
      return json as {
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
      const { data, error } = await (supabase.from("user_draw_favorites" as any) as any)
        .select("*, draw_games(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as (UserDrawFavorite & { draw_games?: { name: string } })[];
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
      const { data, error } = await (supabase.from("user_draw_favorites" as any) as any)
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
      const { error } = await (supabase.from("user_draw_favorites" as any) as any).delete().eq("id", id);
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
      const { data, error } = await (supabase.from("user_draw_transactions" as any) as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as UserDrawTransaction[];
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
      const { data, error } = await (supabase.from("user_draw_transactions" as any) as any)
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
      const { error } = await (supabase.from("user_draw_transactions" as any) as any).delete().eq("id", id);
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
      const { data: journals, error: journalErr } = await (supabase.from("user_draw_journal" as any) as any)
        .select("cost,win_amount")
        .not("status", "eq", "draft");
      if (journalErr) throw journalErr;

      const { data: transactions, error: txErr } = await (supabase.from("user_draw_transactions" as any) as any).select(
        "amount,category",
      );
      if (txErr) throw txErr;

      const totalCosts = (journals ?? []).reduce((sum: number, j: any) => sum + (j.cost ?? 0), 0);
      const totalWinnings = (journals ?? []).reduce((sum: number, j: any) => sum + (j.win_amount ?? 0), 0);
      const totalDeposits = (transactions ?? []).reduce(
        (sum: number, t: any) => sum + (t.category === "deposit" ? t.amount : 0),
        0,
      );
      const totalWithdrawals = (transactions ?? []).reduce(
        (sum: number, t: any) => sum + (t.category === "withdrawal" ? t.amount : 0),
        0,
      );
      const balance = totalDeposits - totalWithdrawals - totalCosts + totalWinnings;
      const netReturn = totalWinnings - totalCosts;
      const roi = totalCosts > 0 ? (netReturn / totalCosts) * 100 : null;
      const playedCount = (journals ?? []).length;
      const wonCount = (journals ?? []).filter((j: any) => (j.win_amount ?? 0) > 0).length;

      return { totalDeposits, totalWithdrawals, totalCosts, totalWinnings, balance, roi, playedCount, wonCount };
    },
  });
}

// ---- Catalog / Locations ----
export function useDrawCatalog(type?: string | null) {
  return useQuery({
    queryKey: ["draws", "catalog", type],
    queryFn: async () => {
      let q = (supabase.from("draw_catalog_items" as any) as any).select("*").order("name");
      if (type) q = q.eq("catalog_type", type);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawCatalogItem[];
    },
  });
}

export function useDrawLocations(city?: string | null) {
  return useQuery({
    queryKey: ["draws", "locations", city],
    queryFn: async () => {
      let q = (supabase.from("draw_locations" as any) as any).select("*").order("city").order("name");
      if (city) q = q.eq("city", city);
      const { data, error } = await q;
      if (error) throw error;
      return data as DrawLocation[];
    },
  });
}

// ---- Subscriptions ----
export function useDrawSubscription(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "subscription", gameId],
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await (supabase.from("draw_user_subscriptions" as any) as any)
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
      const existing = await (supabase.from("draw_user_subscriptions" as any) as any)
        .select("id")
        .eq("user_id", user.id)
        .eq("game_id", params.game_id)
        .maybeSingle();
      if (existing?.data) {
        const { error } = await (supabase.from("draw_user_subscriptions" as any) as any)
          .update({ notify_new_results: params.notify_new_results, notify_jackpots: params.notify_jackpots ?? false })
          .eq("id", (existing.data as any).id);
        if (error) throw error;
      } else {
        const { error } = await (supabase.from("draw_user_subscriptions" as any) as any).insert({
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
