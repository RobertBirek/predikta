import { compareHalves } from "../../../src/features/domains/draws/halves";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../../backups/errors";
import { validResult } from "./validation";
import { getLottoApiGameType } from "./lotto-openapi";
import { warsawDate, warsawMidnight } from "../../../src/features/domains/draws/calendar";

type Row = {
  draw_date: string;
  main_numbers: number[];
  special_numbers: number[];
  draw_result_reviews: { reason: string } | null;
};
export function summarizePeriod(rows: Row[], key: string, max: number) {
  const type = getLottoApiGameType(key);
  if (!type || !Number.isInteger(max) || max < 1 || max > 100)
    throw new ApiError(400, "validation_error", "Nieobsługiwana gra.");
  const valid = rows.filter(
    (r) =>
      (!r.draw_result_reviews || r.draw_result_reviews.reason === "tiers") &&
      validResult(type, r.main_numbers, r.special_numbers),
  );
  if (!valid.length) throw new ApiError(404, "resource_not_found", "Brak potwierdzonych wyników w tym okresie.");
  const counts = Array.from({ length: max }, (_, i) => ({ number: i + 1, count: 0, ago: null as number | null }));
  valid.forEach((r, index) =>
    r.main_numbers.forEach((n) => {
      if (!counts[n - 1]) throw new ApiError(409, "validation_error", "Niezgodny zakres gry.");
      counts[n - 1].count++;
      counts[n - 1].ago ??= index;
    }),
  );
  return {
    trials: valid.map((r) => ({ date: r.draw_date, numbers: r.main_numbers })),
    first: valid.at(-1)!.draw_date,
    last: valid[0].draw_date,
    total: valid.length,
    skipped: rows.length - valid.length,
    counts,
  };
}
export async function periodReport(client: SupabaseClient, id: unknown, period: unknown, limit: unknown = 500) {
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 500)
    throw new ApiError(400, "validation_error", "Nieprawidłowy rozmiar próby.");
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) || !(period === 7 || period === 30 || period === 90))
    throw new ApiError(400, "validation_error", "Wybierz grę i okres raportu.");
  const game = await client
    .from("draw_games")
    .select("name,key,main_numbers_max")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();
  if (game.error || !game.data) throw new ApiError(404, "resource_not_found", "Brak aktywnej gry.");
  const now = new Date();
  const from = new Date(warsawDate(now));
  from.setUTCDate(from.getUTCDate() - period + 1);
  const { data, error, count } = await client
    .from("qualified_draw_results")
    .select("draw_date,main_numbers,special_numbers,draw_result_reviews(reason)", { count: "exact" })
    .eq("game_id", id)
    .gte("draw_date", warsawMidnight(from))
    .lte("draw_date", now.toISOString())
    .order("draw_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error || !data || count == null || data.length !== Math.min(count, limit))
    throw new ApiError(503, "report_unavailable", "Nie można potwierdzić zakresu raportu.");
  return {
    name: game.data.name,
    days: period,
    available: count,
    ...summarizePeriod(data as unknown as Row[], game.data.key, game.data.main_numbers_max),
  };
}
export function questionText(body: Record<string, unknown>) {
  if (body.consent_given !== true)
    throw new ApiError(400, "validation_error", "Potwierdź zgodę na wysłanie pytania i statystyk do AI.");
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (
    !question ||
    question.length > 400 ||
    /wytypuj|obstaw|prognoz|przewid|jakie liczby (?:padną|wybrać)|pewniak|zagrać/i.test(question)
  )
    throw new ApiError(400, "validation_error", "Zapytaj o historyczne wyniki, bez typowania kolejnych losowań.");
  return question;
}

export function modelContext(report: ReturnType<typeof summarizePeriod>, question: string, previous: unknown) {
  const { trials, ...summary } = report;
  const history = Array.isArray(previous)
    ? previous.slice(-3).filter((q): q is string => typeof q === "string" && q.length <= 400)
    : [];
  const related = [question, ...history.slice().reverse()].find((q) => /\d/.test(q)) ?? "";
  const numbers = [...new Set(related.match(/\d+/g)?.map(Number) ?? [])];
  const valid = numbers.length > 0 && numbers.length <= 10 && numbers.every((n) => n > 0 && n <= report.counts.length);
  const matches = valid ? trials.filter((t) => numbers.every((n) => t.numbers.includes(n))) : [];
  return {
    report: summary,
    halves: /połow|stars[z]|nowsz|zmieni|zmian/i.test(question) ? compareHalves(trials, report.counts.length) : null,
    previous: history,
    question,
    cooccurrence: valid ? { numbers, count: matches.length, last: matches[0]?.date ?? null } : null,
  };
}
