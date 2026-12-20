// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { laboratory } from "../../../server/domains/draws/experiment";

it("uzupełnia próbę laboratoryjną po wyłączeniach i walidacji liczb", async () => {
  const rows = Array.from({ length: 535 }, (_, i) => ({
    draw_date: new Date(Date.UTC(2026, 0, 1 - i)).toISOString(),
    main_numbers: i === 1 ? [1, 1, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6],
    special_numbers: [],
    draw_result_reviews: i === 0 ? { reason: "numbers" } : null,
  }));
  const client = createClient("https://example.invalid", "test", {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/draw_games"))
          return Response.json({ key: "lotto", main_numbers_max: 49, main_numbers_count: 6 });
        if (url.pathname.endsWith("/draw_lab_rounds")) return Response.json([]);
        const result = url.pathname.endsWith("/qualified_draw_results") ? rows.slice(1) : rows;
        const offset = Number(url.searchParams.get("offset"));
        return Response.json(result.slice(offset, offset + Number(url.searchParams.get("limit"))));
      },
    },
  });
  const { history } = await laboratory(client, "00000000-0000-4000-8000-000000000075");
  expect(history).toHaveLength(530);
  expect(history[0].date).toBe(rows[2].draw_date);
  expect(history.at(-1)?.date).toBe(rows[531].draw_date);
});
