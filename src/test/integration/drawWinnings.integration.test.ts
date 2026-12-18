import { savePrizeTiers } from "../../../server/domains/draws/prize-sync";
import { expect, it, vi } from "vitest";
import { getServiceClient, isIntegrationAvailable } from "./supabaseFixture";

vi.mock("@/integrations/supabase/client", () => ({ supabase: getServiceClient() }));

it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "PostgREST ogranicza osadzone losowania osobno dla każdej gry",
  async () => {
    const { fetchLatestDrawPerGame } = await import("@/features/domains/draws/hooks");
    const client = getServiceClient();
    const { data: games } = await client.from("draw_games").select("id").order("name").limit(2).throwOnError();
    const rows = [0, 0, 1].map((game, i) => ({
      id: crypto.randomUUID(),
      game_id: games[game].id,
      draw_system_id: 910000000 + i,
      draw_date: "2099-01-0" + (3 - i) + "T12:00:00Z",
      main_numbers: [1, 2, 3, 4, 5, 6],
      dedupe_key: crypto.randomUUID(),
    }));
    await client.from("draw_results").insert(rows).throwOnError();
    try {
      await client
        .from("draw_result_tiers")
        .insert({
          draw_result_id: rows[2].id,
          tier_code: "1",
          tier_label: "Stopień 1",
          winners_count: 2,
          prize_amount: 15,
        })
        .throwOnError();
      await savePrizeTiers(client, rows[2].id, [
        { tierCode: "1", tierLabel: "Stopień 1", winnersCount: 3, prizeAmount: null },
        { tierCode: "2", tierLabel: "Stopień 2", winnersCount: 0, prizeAmount: null },
        { tierCode: "3", tierLabel: "Stopień 3", winnersCount: 0, prizeAmount: 0 },
      ]);
      const { data } = await fetchLatestDrawPerGame();
      const selected = data.filter((draw) => games.some((game) => game.id === draw.game_id));
      expect(selected).toMatchObject([{ id: rows[0].id, draw_result_tiers: [] }, { id: rows[2].id }]);
      const tiers = selected[1].draw_result_tiers!.sort((a, b) => a.tier_code.localeCompare(b.tier_code));
      expect(tiers).toMatchObject([
        { tier_code: "1", winners_count: 3, prize_amount: 15, currency: "PLN" },
        { tier_code: "2", winners_count: 0, prize_amount: null, currency: "PLN" },
        { tier_code: "3", winners_count: 0, prize_amount: 0, currency: "PLN" },
      ]);
      expect(tiers[0].updated_at).toBeTruthy();
    } finally {
      await client
        .from("draw_results")
        .delete()
        .in(
          "id",
          rows.map((row) => row.id),
        )
        .throwOnError();
    }
  },
);

it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "historia kuponu rozdziela gry, pomija przyszłość i ogranicza strony do czasu po zapisie",
  async () => {
    const { fetchTicketDraws, fetchTicketHistory } = await import("@/features/domains/draws/hooks");
    const client = getServiceClient();
    const { data: games } = await client.from("draw_games").select("id").order("name").limit(2).throwOnError();
    const now = Date.now();
    const rows = Array.from({ length: 11 }, (_, i) => ({
      id: crypto.randomUUID(),
      game_id: games[i === 10 ? 1 : 0].id,
      draw_system_id: 920000000 + i,
      draw_date: new Date(now + (i === 10 ? -1 : 1 - i * 2) * 60_000).toISOString(),
      main_numbers: [1, 2, 3, 4, 5, 6],
      special_numbers: [7],
      dedupe_key: crypto.randomUUID(),
    }));
    await client.from("draw_results").insert(rows).throwOnError();
    try {
      const both = await fetchTicketDraws(games.map((g) => g.id));
      const first = both.find((g) => g.id === games[0].id)!;
      expect(first.draw_results.map((d) => d.id)).toEqual(rows.slice(1, 8).map((d) => d.id));
      expect(both.find((g) => g.id === games[1].id)?.draw_results[0].id).toBe(rows[10].id);
      const older = (page: number) => fetchTicketHistory(first.id, rows[9].draw_date, rows[1].draw_date, page);
      expect((await older(0)).map((d) => d.id)).toEqual(rows.slice(2, 8).map((d) => d.id));
      expect((await older(1)).map((d) => d.id)).toEqual(rows.slice(7, 9).map((d) => d.id));
    } finally {
      await client
        .from("draw_results")
        .delete()
        .in(
          "id",
          rows.map((r) => r.id),
        )
        .throwOnError();
    }
  },
);

it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "przypisuje progi do właściwego losowania i sumuje kwoty również za limitem REST",
  async () => {
    const { fetchTicketDraws, fetchTicketHistory, fetchTicketSummary } = await import("@/features/domains/draws/hooks");
    const client = getServiceClient();
    const { data: game } = await client.from("draw_games").select("*").eq("key", "lotto").single().throwOnError();
    const start = Date.now() - 2000 * 60000;
    const rows = Array.from({ length: 1002 }, (_, i) => ({
      id: crypto.randomUUID(),
      game_id: game.id,
      draw_system_id: 930000000 + i,
      draw_date: new Date(start + i * 60000).toISOString(),
      main_numbers: i % 500 === 1 ? [1, 2, 3, 7, 8, 9] : [1, 2, 7, 8, 9, 10],
      special_numbers: [],
      dedupe_key: crypto.randomUUID(),
    }));
    const ticket = {
      id: "test",
      user_id: "test",
      game_id: game.id,
      main_numbers: [1, 2, 3, 4, 5, 6],
      special_numbers: [],
      generation_mode: "random",
      filters_json: {},
      ai_used: false,
      disclaimer_shown: true,
      comparison_group_id: null,
      created_at: rows[0].draw_date,
      updated_at: rows[0].draw_date,
    };
    await client.from("draw_results").insert(rows).throwOnError();
    try {
      const latest = rows[1001];
      for (const [index, amount] of [
        [1, 10.1],
        [501, 12.2],
        [1001, 15.3],
      ]) {
        await savePrizeTiers(client, rows[index].id, [
          { tierCode: "4", tierLabel: "Stopień 4", winnersCount: 27, prizeAmount: amount },
          { tierCode: "2", tierLabel: "Stopień 2", winnersCount: 1, prizeAmount: 500 },
          { tierCode: "1", tierLabel: "Stopień 1", winnersCount: 0, prizeAmount: 0 },
        ]);
      }
      const [current] = await fetchTicketDraws([game.id]);
      expect(current.draw_results).toHaveLength(7);
      expect(current.draw_results[0].draw_result_tiers).toHaveLength(2);
      expect(current.draw_results[1].draw_result_tiers).toEqual([]);
      const older = await fetchTicketHistory(game.id, ticket.created_at, latest.draw_date, 99);
      expect(older[4].draw_result_tiers).toEqual(
        expect.arrayContaining([expect.objectContaining({ prize_amount: 12.2 })]),
      );
      const summary = () => fetchTicketSummary(ticket, game, latest, new AbortController().signal);
      expect(await summary()).toEqual({ total: 1001, priced: 3, unknown: 0, cents: 3760 });
      await client.from("draw_result_reviews").insert({ result_id: rows[501].id, reason: "tiers" }).throwOnError();
      expect(await summary()).toEqual({ total: 1001, priced: 2, unknown: 1, cents: 2540 });
    } finally {
      for (let i = 0; i < rows.length; i += 100)
        await client
          .from("draw_results")
          .delete()
          .in(
            "id",
            rows.slice(i, i + 100).map((row) => row.id),
          )
          .throwOnError();
    }
  },
);
