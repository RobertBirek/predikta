import { expect, it } from "vitest";
import { reconcileTicketAlerts } from "../../../server/domains/draws/ticket-alerts";
import { getServiceClient, isIntegrationAvailable } from "./supabaseFixture";

it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "powtórzenia i korekty zachowują jeden dzienny wpis na kupon oraz stan odczytu",
  async () => {
    const client = getServiceClient();
    const game = { id: crypto.randomUUID(), name: "Gra testowa" };
    const owner = crypto.randomUUID();
    const ticket = {
      id: crypto.randomUUID(),
      user_id: owner,
      created_at: "2026-03-26T08:00:00Z",
      notify_from: "2026-03-26T09:00:00Z",
      notify_min_hits: 2,
      main_numbers: [1, 2, 3, 4, 5, 6],
      special_numbers: [],
    };
    const draw = {
      draw_system_id: 123,
      draw_date: "2026-03-27T09:00:00Z",
      main_numbers: [1, 2, 7, 8, 9, 10],
      special_numbers: [],
    };
    const run = (draws: (typeof draw)[]) =>
      reconcileTicketAlerts(client, game, [ticket], "2026-03-27", draws, AbortSignal.timeout(5000));
    const read = async () => (await client.from("notifications").select("*").eq("user_id", owner).throwOnError()).data;
    try {
      await Promise.all([run([draw]), run([draw])]);
      const first = await read();
      expect(first).toHaveLength(1);
      expect(first[0].title).toContain(ticket.id.slice(0, 8).toUpperCase());
      expect(first[0].message).toContain("Główne 2 z 6");
      await client.from("notifications").update({ is_read: true }).eq("id", first[0].id).throwOnError();
      await run([draw, { ...draw, draw_system_id: 124, main_numbers: [1, 2, 3, 7, 8, 9] }]);
      expect(await read()).toEqual([
        expect.objectContaining({
          id: first[0].id,
          is_read: true,
          link: "/draws/history?game_id=" + game.id + "&draw=124",
        }),
      ]);
      await run([{ ...draw, main_numbers: [1, 7, 8, 9, 10, 11] }]);
      expect(await read()).toHaveLength(0);
    } finally {
      await client.from("notifications").delete().eq("user_id", owner).throwOnError();
    }
  },
);
