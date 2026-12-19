import { describe, it, expect } from "vitest";
import { recordRound } from "../../../server/domains/draws/wallet";
import { portfolio, firstDay, type DayScore } from "@/features/domains/draws/wallet";
const game = {
  key: "szybkie_600",
  name: "Szybkie 600",
  id: "g",
  main_numbers_count: 6,
  main_numbers_min: 1,
  main_numbers_max: 32,
  special_numbers_count: 0,
  special_numbers_min: null,
  special_numbers_max: null,
};
function run(price: number | null, early = false) {
  const days = new Map<string, DayScore>();
  recordRound(days, game, {
    id: "r",
    saved_at: early ? "2026-03-29T23:00Z" : "2026-03-29T21:00Z",
    picks: { Pro: [1, 2, 7, 8, 9, 10], Losowy: [7, 8, 9, 10, 11, 12] },
    draw_results: {
      id: "d",
      game_id: "g",
      draw_system_id: 1,
      draw_date: "2026-03-29T22:30Z",
      main_numbers: [1, 2, 3, 4, 5, 6],
      special_numbers: [],
      draw_result_tiers: [{ tier_code: "5", currency: "PLN", prize_amount: price }],
    },
  });
  return { today: "2026-04-05", days: [...days.values()], price: 2, canPrice: true };
}
describe("Portfel", () => {
  it("liczy wynik i porównanie w tych samych rundach", () => {
    const data = run(4);
    expect(data.days[0].day).toBe("2026-03-30");
    const rows = portfolio(data, 7, "2,50");
    expect(rows[0]).toMatchObject({ name: "Pro", delta: 2, expense: 250, prize: 400, balance: 150, roi: 60 });
    expect(rows[1]).toMatchObject({ prize: 0, roi: -100 });
  });
  it("pomija niepełną wycenę i błędny koszt", () => {
    for (const amount of [null, 0]) expect(portfolio(run(amount), 30, "2")[0].roi).toBeNull();
    for (const input of ["", "0", "2.555", "-2"]) expect(portfolio(run(2), 30, input)[0].balance).toBeNull();
  });
  it("pilnuje dat i zapisu przed wynikiem", () => {
    expect(firstDay("2026-04-05", 90)).toBe("2026-01-06");
    expect(run(2, true).days).toEqual([]);
    expect(portfolio({ ...run(2), today: "2026-04-06" }, 7, "2")).toEqual([]);
  });
});
