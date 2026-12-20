import type { SupabaseClient } from "@supabase/supabase-js";
import { strategies, training, type LabData, type Round } from "../../../src/features/domains/draws/experiment";
import { getLottoApiGameType } from "./lotto-openapi";
import { validResult } from "./validation";
import { ApiError } from "../../backups/errors";
type Source = {
  draw_date: string;
  main_numbers: number[];
  special_numbers: number[];
  draw_result_reviews?: { reason: string } | null;
};
const fields = "draw_date,main_numbers,special_numbers,draw_result_reviews(reason)";
const unavailable = () => new ApiError(503, "report_unavailable", "Nie można odczytać danych laboratorium.");
async function sample(client: SupabaseClient, id: string, amount: number) {
  const { data: game, error } = await client
    .from("draw_games")
    .select("key,main_numbers_count,main_numbers_max")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !game) throw unavailable();
  const type = getLottoApiGameType(game.key);
  if (!type) throw unavailable();
  const config = {
    pool: game.main_numbers_max as number,
    size: ["multi_multi", "keno"].includes(game.key) ? 10 : (game.main_numbers_count as number),
  };
  const now = new Date().toISOString();
  const allowed = (r: Source) =>
    (!r.draw_result_reviews || r.draw_result_reviews.reason === "tiers") &&
    validResult(type, r.main_numbers, r.special_numbers);
  const convert = (r: Source) => ({ date: r.draw_date, numbers: r.main_numbers });
  const history: LabData["history"] = [];
  for (let offset = 0; history.length < amount; offset += amount) {
    const results = await client
      .from("qualified_draw_results")
      .select("draw_date,main_numbers,special_numbers")
      .eq("game_id", id)
      .lte("draw_date", now)
      .order("draw_date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + amount - 1);
    if (results.error || !results.data) throw unavailable();
    for (const row of results.data) {
      if (allowed(row)) history.push(convert(row));
      if (history.length === amount) break;
    }
    if (results.data.length < amount) break;
  }
  return { config, history, allowed, convert };
}
export async function advanceLab(client: SupabaseClient, id: string) {
  const { config, history } = await sample(client, id, 60);
  if (history.length < training) return "insufficient";
  const picks = strategies(config, history.slice(0, training));
  const { error, data } = await client.rpc("advance_draw_lab", { p_game: id, p_last: history[0].date, p_picks: picks });
  if (error) throw unavailable();
  return data;
}
export async function laboratory(client: SupabaseClient, id: unknown): Promise<LabData> {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
    throw new ApiError(400, "validation_error", "Wybierz grę.");
  const { config, history, allowed, convert } = await sample(client, id, 530);
  const { data, error } = await client
    .from("draw_lab_rounds")
    .select(`saved_at,picks,result_id,draw_results(${fields})`)
    .eq("game_id", id)
    .order("saved_at", { ascending: false })
    .limit(501);
  if (error || !data) throw unavailable();
  const live: Round[] = [];
  for (const r of data as unknown as {
    saved_at: string;
    picks: Round["picks"];
    result_id: string | null;
    draw_results: Source | null;
  }[]) {
    if (
      r.result_id &&
      (!r.draw_results || !allowed(r.draw_results) || Date.parse(r.draw_results.draw_date) <= Date.parse(r.saved_at))
    )
      continue;
    live.push({ saved: r.saved_at, picks: r.picks, draw: r.draw_results ? convert(r.draw_results) : null });
  }
  return { config, history, live };
}
