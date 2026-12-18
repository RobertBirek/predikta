import { describe, expect, it } from "vitest";
import { compareTickets } from "@/features/domains/draws/ticketComparison";
import type { SavedTicket, TicketDraw, TicketGame } from "@/features/domains/draws/ticketChecks";

const date = (day: number) => new Date(Date.UTC(2026, 1, day)).toISOString();
const ticket: SavedTicket = {
  game_id: "a",
  id: "a1",
  main_numbers: [1, 2, 3, 4, 5],
  special_numbers: [1, 2],
  created_at: date(2),
};
function draw(day: number, extra: Partial<TicketDraw> = {}): TicketDraw {
  return {
    id: String(day),
    draw_date: date(day),
    game_id: "a",
    draw_system_id: day,
    main_numbers: [2, 3, 6, 7, 8],
    special_numbers: [2, 3],
    ...extra,
  };
}
const game: TicketGame & { draw_results: TicketDraw[] } = {
  id: "a",
  key: "eurojackpot",
  name: "Eurojackpot",
  main_numbers_count: 5,
  main_numbers_min: 1,
  main_numbers_max: 50,
  special_numbers_count: 2,
  special_numbers_min: 1,
  special_numbers_max: 12,
  draw_results: [draw(3), draw(2), draw(1)],
};

describe("Porównania historyczne", () => {
  it("liczy pary po zapisie, rozróżnia liczby dodatkowe i stosuje wspólny okres tylko w grupie", () => {
    const older = { ...ticket, id: "a2", created_at: date(1), main_numbers: [11, 12, 13, 14, 15] };
    const games = [game, { ...game, id: "b", draw_results: [draw(2, { game_id: "b" })] }];
    const tickets = [ticket, older, { ...older, id: "b1", game_id: "b" }];
    const [a, b] = compareTickets(tickets, games, 50, false).groups;
    expect(a).toMatchObject({ checked: 3, withHit: 1, withSpecial: 3, distribution: [2, 0, 1, 0, 0, 0] });
    expect(a.rows).toMatchObject([
      { checked: 1, best: 2 },
      { checked: 2, best: 0 },
    ]);
    expect(a.timeline.slice(0, 2)).toMatchObject([
      { checked: 2, hits: 1 },
      { checked: 1, hits: 0 },
    ]);
    expect(b.checked).toBe(1);
    const same = compareTickets(tickets, games, 50, true);
    expect(same.groups.map((g) => g.checked)).toEqual([2, 1]);
    expect(compareTickets(tickets, games, 1, false).groups[0].checked).toBe(2);
  });
  it("nie obniża odsetka przez weryfikowane i uszkodzone wyniki, liczy trafienia przy weryfikacji kwot", () => {
    const draw_results = [
      draw(7, { draw_result_reviews: { reason: "identity" } }),
      draw(6, { draw_result_reviews: { reason: "historical" } }),
      draw(5, { main_numbers: [2, 2, 6, 7, 8] }),
      draw(4, { special_numbers: [] }),
      draw(3, { draw_result_reviews: { reason: "tiers" } }),
    ];
    const report = compareTickets(
      [{ ...ticket, id: "bad", main_numbers: [] }, ticket],
      [{ ...game, draw_results }],
      50,
      false,
    );
    expect(report.invalid).toBe(1);
    expect(report.groups[0]).toMatchObject({ checked: 1, withHit: 1, skipped: 4, rows: [{ skipped: 4 }] });
  });
  it.each(["keno", "multi_multi"])("rozdziela rozmiary zestawów i obsługuje 20 wylosowanych liczb dla %s", (key) => {
    const result = draw(3, {
      main_numbers: Array.from({ length: 20 }, (_, i) => i + 1),
      special_numbers: key === "keno" ? [] : [2],
    });
    const variable = {
      ...game,
      key,
      main_numbers_count: 10,
      special_numbers_count: 0,
      draw_results: [result, draw(3)],
    };
    const small = { ...ticket, main_numbers: [2], special_numbers: [] };
    const large = { ...small, id: "b", main_numbers: [1, 2, 3] };
    const { groups } = compareTickets([small, large], [variable], 20, false);
    expect(groups).toMatchObject([
      { distribution: [0, 1], skipped: 1, withSpecial: 0 },
      { distribution: [0, 0, 0, 1], skipped: 1 },
    ]);
  });
  it("nie liczy wyniku sprzed zapisu jako zera trafień", () => {
    expect(compareTickets([{ ...ticket, created_at: date(4) }], [game], 20, false).groups[0]).toMatchObject({
      checked: 0,
      skipped: 0,
    });
  });
});
