import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { warsawDate, warsawMidnight } from "../../../src/features/domains/draws/calendar";

type Numbers = { main_numbers: number[]; special_numbers: number[] };
type Subscription = Numbers & {
  id: string;
  user_id: string;
  created_at: string;
  notify_from: string;
  notify_min_hits: number;
};
type Draw = Numbers & {
  draw_date: string;
  draw_system_id: number;
  draw_result_reviews?: { reason: string } | null;
};
type Game = { id: string; name: string };

function dailyId(ticket: Subscription, day: string) {
  // Jeden klucz także przy równoległych synchronizacjach.
  const hash = createHash("sha256").update(["ticket-hits", ticket.user_id, ticket.id, day].join("/")).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-");
}

export function bestMatch(ticket: Subscription, draws: Draw[]) {
  const since = Math.max(Date.parse(ticket.created_at), Date.parse(ticket.notify_from));
  const min = ticket.notify_min_hits;
  if (!Number.isFinite(since) || !Number.isInteger(min) || min < 1 || min > ticket.main_numbers.length) return null;
  let best: { main: number; extra: number; number: number } | null = null;
  for (const draw of draws) {
    if (!(Date.parse(draw.draw_date) > since)) continue;
    if (draw.draw_result_reviews && draw.draw_result_reviews.reason !== "tiers") continue;
    const main = ticket.main_numbers.filter((n) => draw.main_numbers.includes(n)).length;
    if (main < min) continue;
    const extra = ticket.special_numbers.filter((n) => draw.special_numbers.includes(n)).length;
    if (!best || main > best.main || (main === best.main && extra > best.extra)) {
      best = { main, extra, number: draw.draw_system_id };
    }
  }
  return best;
}

export async function reconcileTicketAlerts(
  client: SupabaseClient,
  game: Game,
  tickets: Subscription[],
  day: string,
  draws: Draw[],
  signal: AbortSignal,
) {
  const batch = tickets.map((ticket) => ({ ticket, id: dailyId(ticket, day) }));
  const { data: existing } = await client
    .from("notifications")
    .select("id,user_id,message,link,created_at")
    .in(
      "id",
      batch.map((item) => item.id),
    )
    .abortSignal(signal)
    .throwOnError();
  const inserts = [];
  for (const { ticket, id } of batch) {
    const current = existing.find((row) => row.id === id);
    if (current && current.user_id !== ticket.user_id) continue;
    const best = bestMatch(ticket, draws);
    if (!best) {
      // Korekta lub wycofanie wyniku może unieważnić wcześniejsze powiadomienie.
      if (current && Date.parse(current.created_at) >= Date.parse(ticket.notify_from))
        await client
          .from("notifications")
          .delete()
          .eq("id", id)
          .eq("user_id", ticket.user_id)
          .abortSignal(signal)
          .throwOnError();
      continue;
    }
    const extra = ticket.special_numbers.length ? ` · Dodatkowe ${best.extra} z ${ticket.special_numbers.length}` : "";
    const message = `#${best.number} · Główne ${best.main} z ${ticket.main_numbers.length}${extra}. Trafienia nie potwierdzają wygranej.`;
    const link = "/draws/history?" + new URLSearchParams({ game_id: game.id, draw: String(best.number) });
    if (!current) {
      inserts.push({
        id,
        user_id: ticket.user_id,
        title: `${game.name} · Kupon ${ticket.id.slice(0, 8).toUpperCase()} · ${day}`,
        message,
        link,
        type: "info",
      });
    } else if (current.message !== message || current.link !== link) {
      // Aktualizacja nie zeruje odczytu i nie przenosi wpisu na początek listy.
      await client
        .from("notifications")
        .update({ message, link })
        .eq("id", id)
        .eq("user_id", ticket.user_id)
        .abortSignal(signal)
        .throwOnError();
    }
  }
  if (inserts.length)
    await client
      .from("notifications")
      .upsert(inserts, { onConflict: "id", ignoreDuplicates: true })
      .abortSignal(signal)
      .throwOnError();
}

// Powtarzamy również po synchronizacji bez zmian. Uzupełnia to braki po przejściowym błędzie
// i uwzględnia wyniki wieczorne pobrane przez nocny harmonogram.
export async function syncTicketAlerts(client: SupabaseClient, game: Game, now = new Date()) {
  const signal = AbortSignal.timeout(10000);
  const today = warsawDate(now);
  const yesterday = warsawDate(new Date(Date.parse(warsawMidnight(new Date(today))) - 1));
  const days = new Map<string, Draw[]>([
    [yesterday, []],
    [today, []],
  ]);
  let cursor: string | undefined;
  for (;;) {
    let query = client
      .from("generated_sets")
      .select("id,user_id,created_at,main_numbers,special_numbers,notify_from,notify_min_hits")
      .eq("game_id", game.id)
      .gt("notify_min_hits", 0)
      .lt("notify_from", now.toISOString())
      .order("id")
      .limit(50);
    if (cursor) query = query.gt("id", cursor);
    const { data: tickets } = await query.abortSignal(signal).throwOnError();
    if (!tickets.length) return;
    if (!cursor) {
      for (let offset = 0; ; ) {
        const { data } = await client
          .from("draw_results")
          .select("draw_date,draw_system_id,main_numbers,special_numbers,draw_result_reviews(reason)")
          .eq("game_id", game.id)
          .gte("draw_date", warsawMidnight(new Date(yesterday)))
          .lte("draw_date", now.toISOString())
          .order("draw_date")
          .order("id")
          .range(offset, offset + 499)
          .abortSignal(signal)
          .throwOnError();
        for (const draw of data as unknown as Draw[]) days.get(warsawDate(new Date(draw.draw_date)))?.push(draw);
        if (data.length < 500) break;
        offset += data.length;
      }
    }
    for (const [day, draws] of days) await reconcileTicketAlerts(client, game, tickets, day, draws, signal);
    cursor = tickets[tickets.length - 1].id;
    if (tickets.length < 50) return;
  }
}
