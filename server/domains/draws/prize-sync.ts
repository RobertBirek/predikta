import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../../backups/errors";
import type { LottoApiGameType } from "./lotto-openapi";

export type PrizeTierRow = {
  tierCode: string;
  tierLabel: string;
  winnersCount: number | null;
  prizeAmount: number | null;
};

export type StoredTier = { tier_code: string; winners_count: number | null; prize_amount: number | null };
export type PrizeCandidate = { drawResultId: string; drawSystemId: number; time: number };

// Minima z bieżących map API służą wyłącznie do planowania ponowień.
// Multi Multi ma luki w numeracji, a w Keno i Multi Multi często nie ma kwot.
const expected: Partial<Record<LottoApiGameType, number>> = {
  EuroJackpot: 12,
  MultiMulti: 93,
  Keno: 40,
  Szybkie600: 5,
};

export function needsPrizes(game: LottoApiGameType, tiers: StoredTier[]) {
  const countsOnly = game === "Keno" || game === "MultiMulti";
  const valid = tiers.filter(
    (tier) => /^\d+$/.test(tier.tier_code) && tier.winners_count != null && (countsOnly || tier.prize_amount != null),
  );
  return valid.length < (expected[game] ?? 1);
}

// W cyklu 15 min przybywa kilka wyników. Rezerwujemy również miejsca dla zaległych.
export function prizeBatch(candidates: PrizeCandidate[]) {
  const newest = [...candidates].sort((a, b) => b.time - a.time || b.drawSystemId - a.drawSystemId);
  return newest.length <= 12 ? newest : [...newest.slice(0, 8), ...newest.slice(-4)];
}

export async function savePrizeTiers(client: SupabaseClient, resultId: string, tiers: PrizeTierRow[]) {
  const updated_at = new Date().toISOString();
  // PostgREST aktualizuje tylko wysłane kolumny. Grupuj po zestawie pól, aby
  // nie wyzerować zapisanych kwot, gdy źródło zwróci same liczby wygranych.
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const tier of tiers) {
    const key = tier.winnersCount == null ? "amount" : tier.prizeAmount == null ? "count" : "both";
    const rows = groups.get(key) ?? [];
    rows.push({
      draw_result_id: resultId,
      tier_code: tier.tierCode,
      tier_label: tier.tierLabel,
      ...(tier.winnersCount != null && { winners_count: tier.winnersCount }),
      ...(tier.prizeAmount != null && { prize_amount: tier.prizeAmount, currency: "PLN" }),
      updated_at,
    });
    groups.set(key, rows);
  }
  for (const rows of groups.values()) {
    const { error } = await client.from("draw_result_tiers").upsert(rows, { onConflict: "draw_result_id,tier_code" });
    if (error) throw new ApiError(500, "validation_error", error.message ?? "Nie udało się zapisać stopni wygranych.");
  }
  return tiers.length;
}
