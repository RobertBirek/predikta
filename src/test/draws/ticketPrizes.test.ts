import { describe, expect, it } from "vitest";
import { summarizePrizes, ticketPrize } from "@/features/domains/draws/ticketPrizes";
import type { TicketGame, TicketDraw } from "@/features/domains/draws/ticketChecks";
import type { GeneratedSet } from "@/features/domains/draws/types";

const range = (n: number, base = 1) => Array.from({ length: n }, (_, i) => base + i);
function sample(key: string, main: number, extra = 0) {
  const [size, bonus] =
    key === "eurojackpot"
      ? [5, 2]
      : key.startsWith("ekstra_")
        ? [5, 1]
        : [key === "mini_lotto" ? 5 : key === "kaskada" ? 12 : 6, 0];
  const game: TicketGame = {
    id: "g",
    key,
    name: key,
    main_numbers_count: size,
    main_numbers_min: 1,
    main_numbers_max: 50,
    special_numbers_count: bonus,
    special_numbers_min: 1,
    special_numbers_max: 12,
  };
  const ticket: GeneratedSet = {
    id: "s",
    user_id: "u",
    game_id: game.id,
    generation_mode: "random",
    main_numbers: range(size),
    special_numbers: range(bonus),
    filters_json: {},
    ai_used: false,
    disclaimer_shown: true,
    comparison_group_id: null,
    created_at: "2026-07-01T10:00:00Z",
    updated_at: "2026-07-01T10:00:00Z",
  };
  const draw: TicketDraw = {
    id: "d",
    game_id: game.id,
    draw_system_id: 7,
    draw_date: "2026-07-01T11:00:00Z",
    main_numbers: [...range(main), ...range(size - main, size + 1)],
    special_numbers: [...range(extra), ...range(bonus - extra, bonus + 1)],
    draw_result_tiers: range(12).map((t) => ({ tier_code: String(t), prize_amount: t + 0.1, currency: "PLN" })),
  };
  return { ticket, game, draw };
}
describe("Kwoty według stopni", () => {
  it.each<[string, string[]]>([
    ["lotto", ["60", "50", "40", "30"]],
    ["lotto_plus", ["60", "50", "40", "30"]],
    ["mini_lotto", ["50", "40", "30"]],
    ["kaskada", ["120", "110", "100", "90", "80"]],
    ["ekstra_pensja", ["51", "50", "41", "40", "31", "30", "21", "20"]],
    ["ekstra_premia", ["51", "50", "41", "40", "31", "30", "21", "20"]],
    ["szybkie_600", ["60", "50", "40", "30", "20"]],
    ["eurojackpot", ["52", "51", "50", "42", "41", "32", "40", "22", "31", "30", "12", "21"]],
  ])("wybiera właściwą pozycję z tabeli %s", (key, cases) => {
    for (const [i, pair] of cases.entries()) {
      const { ticket, game, draw } = sample(key, Number(pair.slice(0, -1)), Number(pair.at(-1)));
      expect(ticketPrize(ticket, game, draw)).toEqual({ status: "priced", tier: i + 1, cents: 100 * (i + 1) + 10 });
    }
    const { ticket, game, draw } = sample(key, 1, 0);
    expect(ticketPrize(ticket, game, draw).status).toBe("outside");
  });
  it("odrzuca obcą grę, wynik sprzed zapisu, wynik niepełny i wszystkie kwoty w weryfikacji", () => {
    const { ticket, game, draw } = sample("lotto", 3);
    for (const change of [{ game_id: "plus" }, { draw_date: ticket.created_at }, { main_numbers: [1, 2, 3] }]) {
      expect(ticketPrize(ticket, game, { ...draw, ...change }).status).toBe("review");
    }
    for (const reason of ["identity", "historical", "tiers"] as const) {
      expect(ticketPrize(ticket, game, { ...draw, draw_result_reviews: { reason } }).status).toBe("review");
    }
    expect(
      summarizePrizes(ticket, game, [
        { ...draw, game_id: "other" },
        { ...draw, draw_date: ticket.created_at },
      ]).total,
    ).toBe(0);
  });
  it("nie oblicza kwot z metadanych, zera, duplikatów, błędnych wartości lub innej waluty", () => {
    const { ticket, game, draw } = sample("lotto", 3);
    const tier = { tier_code: "4", currency: "PLN", prize_amount: 5 };
    for (const draw_result_tiers of [
      [],
      [tier, tier],
      [{ ...tier, tier_code: "prizesValues" }],
      [{ ...tier, currency: "EUR" }],
      ...[null, 0, -1, Infinity, NaN, 5.001, Number.MAX_SAFE_INTEGER].map((prize_amount) => [
        { ...tier, prize_amount },
      ]),
    ]) {
      expect(ticketPrize(ticket, game, { ...draw, draw_result_tiers })).toEqual({ status: "missing", tier: 4 });
    }
  });
  it.each(["keno", "multi_multi", "nowa"])("nie zgaduje stawki ani wariantu %s", (key) => {
    const { ticket, game, draw } = sample(key, 3);
    expect(ticketPrize(ticket, game, draw).status).toBe("unsupported");
  });
});
