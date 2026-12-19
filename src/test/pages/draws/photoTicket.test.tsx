import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { scanGame, scanLines, ticketDate, moneyInCents } from "@/features/domains/draws/photoTicket";
import { SpendingReminder, WatchList } from "@/components/draws/PlayerWatch";
const lotto = {
  id: "a",
  key: "lotto",
  name: "Lotto",
  main_numbers_min: 1,
  main_numbers_max: 49,
  main_numbers_count: 6,
  special_numbers_count: 0,
  special_numbers_min: null,
  special_numbers_max: null,
};
const mini = { ...lotto, id: "b", name: "Mini Lotto", main_numbers_max: 42, main_numbers_count: 5 };
const change = vi.fn();
vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => ({ data: [{ ...lotto, is_active: true }] }),
  useFollowedGames: () => ({ data: [{ game_id: "a", notify_new_results: true, notify_jackpots: true }] }),
  useToggleDrawSubscription: () => ({ mutate: change }),
  usePlayerUpdates: () => ({
    data: [
      {
        id: "a",
        draw_results: [
          {
            game_id: "a",
            id: "d",
            draw_system_id: 123,
            draw_date: "2026-01-02",
            main_numbers: [1, 2, 3, 4, 5, 6],
            special_numbers: [],
          },
        ],
        draw_jackpot_snapshots: [{ jackpot_value: 100, next_draw_at: "2099-12-01" }],
      },
    ],
  }),
}));
describe("Odczyt kuponu", () => {
  it("odróżnia gry o podobnych nazwach i rozpoznaje pełne zestawy", () => {
    const text = "MINI LOTTO\n17.12.2026\nA. 01 04 15 27 39\nB. 01 04 15 27 40\nC. 01 01 15 27 40\nD. 01 04 15 27 49";
    expect(scanGame(text, [lotto, mini])).toBe("b");
    expect(scanLines(text, mini).map((x) => x.main_numbers)).toEqual([
      [1, 4, 15, 27, 39],
      [1, 4, 15, 27, 40],
    ]);
    expect(ticketDate(text)).toBe("2026-12-17");
  });
  it("nie wybiera jednej z kilku dat ani nie poprawia niemożliwej daty", () => {
    expect(ticketDate("17.12.2026 18.12.2026")).toBe("");
    expect(ticketDate("31/02/26")).toBe("");
    expect(ticketDate("2026-01-03")).toBe("2026-01-03");
  });
  it("oddziela obie pule", () => {
    const euro = {
      ...lotto,
      main_numbers_count: 5,
      special_numbers_count: 2,
      special_numbers_min: 1,
      special_numbers_max: 12,
    };
    expect(scanLines("1 2 3 4 5 + 2 7", euro)[0].special_numbers).toEqual([2, 7]);
    expect(scanLines("1 2 3 4 5 6 7 8", euro)).toEqual([]);
    expect(scanLines("1 2 3 4 5 + 2 13", euro)).toEqual([]);
  });
});
describe("Pulpit", () => {
  beforeEach(() => localStorage.clear());
  it("przelicza grosze i odrzuca błędne kwoty", () => {
    expect(moneyInCents("13,01")).toBe(1301);
    for (const wrong of ["-1", "1.234", "", "Infinity", "1e4"]) expect(moneyInCents(wrong)).toBeNull();
  });
  it("przypomina przy 80% i po osiągnięciu limitu, pozwala usunąć próg", () => {
    const view = render(<SpendingReminder owner="a" month="maj" spent={8} />);
    fireEvent.change(screen.getByLabelText("Limit w zł"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("Zapisz limit"));
    expect(screen.getByRole("status")).toHaveTextContent("zbliżają");
    view.rerender(<SpendingReminder owner="a" month="maj" spent={10} />);
    expect(screen.getByRole("status")).toHaveTextContent("osiągnięty");
    fireEvent.click(screen.getByText("Usuń limit"));
    expect(localStorage.getItem("draws:limit:a")).toBeNull();
  });
  it("oznacza odczyt wyłącznie na bieżącym koncie i zachowuje drugą subskrypcję", () => {
    const view = render(
      <MemoryRouter>
        <WatchList owner="a" />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Kumulacja ·/)).toBeVisible();
    fireEvent.click(screen.getByText("Oznacz jako przeczytane"));
    expect(screen.queryByText("Nowe")).toBeNull();
    fireEvent.click(screen.getByLabelText("Wyniki"));
    expect(change).toHaveBeenCalledWith({ game_id: "a", notify_new_results: false, notify_jackpots: true });
    view.rerender(
      <MemoryRouter>
        <WatchList owner="b" />
      </MemoryRouter>,
    );
    expect(screen.getByText("Nowe")).toBeVisible();
  });
});
