import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../../backups/errors";
import { getLottoApiGameType } from "./lotto-openapi";
import { validPool, validResult } from "./validation";
import { warsawDate, warsawMidnight } from "../../../src/features/domains/draws/calendar";
import { ticketPrize, hasPrizeTable } from "../../../src/features/domains/draws/ticketPrizes";
import type { TicketDraw, TicketGame } from "../../../src/features/domains/draws/ticketChecks";
import { firstDay, type DayScore, type Wallet } from "../../../src/features/domains/draws/wallet";

type Item = { id: string; saved_at: string; picks: Record<string, number[]>; draw_results: TicketDraw };
export function recordRound(days: Map<string, DayScore>, game: TicketGame, row: Item) {
  const d = row.draw_results;
  const type = getLottoApiGameType(game.key);
  if (
    !type ||
    !d ||
    d.game_id !== game.id ||
    !(Date.parse(d.draw_date) > Date.parse(row.saved_at)) ||
    (d.draw_result_reviews && d.draw_result_reviews.reason !== "tiers") ||
    !validResult(type, d.main_numbers, d.special_numbers)
  )
    return;
  const size = ["keno", "multi_multi"].includes(game.key) ? 10 : game.main_numbers_count;
  if (!row.picks.Losowy || !Object.values(row.picks).every((a) => validPool(a, size, game.main_numbers_max))) return;
  const day = warsawDate(new Date(d.draw_date));
  const hits = (a: number[]) => a.filter((n) => d.main_numbers.includes(n)).length;
  for (const [name, main_numbers] of Object.entries(row.picks)) {
    const key = day + ":" + name;
    const s = days.get(key) ?? { day, name, n: 0, hits: 0, random: 0, known: 0, cents: 0 };
    s.n++;
    s.hits += hits(main_numbers);
    s.random += hits(row.picks.Losowy);
    const p = ticketPrize(
      { id: row.id, game_id: game.id, created_at: row.saved_at, main_numbers, special_numbers: [] },
      game,
      d,
    );
    if (p.status === "priced" || p.status === "outside") s.known++;
    if (p.status === "priced") s.cents += p.cents;
    days.set(key, s);
  }
}
export async function wallet(client: SupabaseClient, id: unknown): Promise<Wallet> {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
    throw new ApiError(400, "validation_error", "Wybierz grę.");
  const fail = () => new ApiError(503, "report_unavailable", "Nie można odczytać wyników.");
  const { data: game, error } = await client
    .from("draw_games")
    .select(
      "id,key,name,main_numbers_min,main_numbers_max,main_numbers_count,main_numbers_count_min,special_numbers_count,special_numbers_min,special_numbers_max",
    )
    .eq("id", id)
    .eq("is_active", true)
    .single();
  if (error || !game) throw fail();
  const now = new Date(),
    today = warsawDate(now),
    start = warsawMidnight(new Date(firstDay(today, 90)));
  const days = new Map<string, DayScore>();
  const canPrice = hasPrizeTable(game.key) && game.special_numbers_count === 0;
  const tiers = canPrice ? ",draw_result_tiers(tier_code,prize_amount,currency)" : "";
  let cursor = "";
  for (;;) {
    let query = client
      .from("draw_lab_rounds")
      .select(
        "id,saved_at,picks,draw_results!inner(id,game_id,draw_date,main_numbers,special_numbers,draw_result_reviews(reason)" +
          tiers +
          ")",
      )
      .eq("game_id", id)
      .gte("draw_results.draw_date", start)
      .lte("draw_results.draw_date", now.toISOString())
      .order("id")
      .limit(500);
    if (cursor) query = query.gt("id", cursor);
    const page = await query;
    if (page.error || !page.data) throw fail();
    const items = page.data as unknown as Item[];
    if (!items.length) break;
    for (const row of items) recordRound(days, game, row);
    cursor = items[items.length - 1].id;
  }
  const info = await client.from("draw_game_infos").select("coupon_price_text").eq("game_id", id).maybeSingle();
  const match = info.data?.coupon_price_text?.match(/(\d+(?:[,.]\d{1,2})?)\s*zł/i);
  const price =
    match && !["kaskada", "lotto_plus", "ekstra_premia"].includes(game.key) ? Number(match[1].replace(",", ".")) : null;
  return { today, days: [...days.values()], price, canPrice };
}
