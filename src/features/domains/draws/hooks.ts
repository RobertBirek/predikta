import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// ---- Games ----
export function useDrawGames() {
  return useQuery({
    queryKey: ["draws", "games"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("draw_games" as any)
        .select("*")
        .order("name");
      if (error) throw error;
      return data as any[];
    },
  });
}

// ---- Results ----
export function useDrawResults(gameId?: string | null, limit = 50, offset = 0) {
  return useQuery({
    queryKey: ["draws", "results", gameId, limit, offset],
    queryFn: async () => {
      let q = supabase
        .from("draw_results" as any)
        .select("*", { count: "exact" })
        .order("draw_date", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error, count } = await q;
      if (error) throw error;
      return { data: data as any[], count };
    },
  });
}

// ---- Statistics ----
export function useDrawStatistics(gameId: string | null) {
  return useQuery({
    queryKey: ["draws", "statistics", gameId],
    queryFn: async () => {
      if (!gameId) return null;
      const { data, error } = await supabase
        .from("draw_stats_snapshots" as any)
        .select("*")
        .eq("game_id", gameId)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as any;
    },
    enabled: !!gameId,
  });
}

// ---- Generated Sets ----
export function useGeneratedSets(limit = 20) {
  return useQuery({
    queryKey: ["draws", "generated_sets", limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("generated_sets" as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as any[];
    },
  });
}

// ---- Journal ----
export function useUserJournal(gameId?: string | null, status?: string | null) {
  return useQuery({
    queryKey: ["draws", "journal", gameId, status],
    queryFn: async () => {
      let q = supabase
        .from("user_draw_journal" as any)
        .select("*")
        .order("play_date", { ascending: false });
      if (gameId) q = q.eq("game_id", gameId);
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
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
      status?: string;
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
          status: entry.status || "draft",
          notes: entry.notes || null,
          tags: [],
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
  });
}

export function useDeleteJournalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("user_draw_journal" as any)
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "journal"] }),
  });
}

// ---- Sync Jobs ----
export function useDrawSyncJobs(gameId?: string | null) {
  return useQuery({
    queryKey: ["draws", "sync_jobs", gameId],
    queryFn: async () => {
      let q = supabase
        .from("draw_sync_jobs" as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (gameId) q = q.eq("game_id", gameId);
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
    },
  });
}
