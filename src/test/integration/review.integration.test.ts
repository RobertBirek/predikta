import { expect, it } from "vitest";
import { getServiceClient, isIntegrationAvailable } from "./supabaseFixture";
import { reviewQueue, decideReview } from "../../../server/domains/draws/reviews";
import { evidence } from "../../../server/domains/draws/review-evidence";
it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "tylko jedna z dwóch równoczesnych decyzji trafia do audytu i nie zmienia losowania",
  async () => {
    const client = getServiceClient();
    const { data: game } = await client.from("draw_games").select("id").eq("key", "keno").single().throwOnError();
    const snapshot = evidence["keno:787955"];
    const id = crypto.randomUUID();
    const numbers = snapshot[2].split(" ").map(Number);
    await client
      .from("draw_results")
      .insert({
        game_id: game.id,
        id,
        draw_date: snapshot[0],
        draw_system_id: 787955,
        main_numbers: numbers,
        special_numbers: [],
        dedupe_key: crypto.randomUUID(),
      })
      .throwOnError();
    try {
      await client.from("draw_result_reviews").insert({ result_id: id, reason: "historical" }).throwOnError();
      const item = (await reviewQueue(client)).items.find((i) => i.id === id)!;
      expect(item.eligible).toBe(true);
      const results = await Promise.allSettled(
        ["approve", "hold"].map((decision) =>
          decideReview(client, crypto.randomUUID(), {
            id,
            decision,
            previous: null,
            confirmed: true,
            version: item.version,
          }),
        ),
      );
      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      const queue = await reviewQueue(client);
      expect(queue.history.filter((h) => h.entity_id === id)).toHaveLength(1);
      expect(queue.items.find((i) => i.id === id)?.main).toEqual(numbers);
    } finally {
      await client.from("draw_results").delete().eq("id", id).throwOnError();
    }
  },
);
