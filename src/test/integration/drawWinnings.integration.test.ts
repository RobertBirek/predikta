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
