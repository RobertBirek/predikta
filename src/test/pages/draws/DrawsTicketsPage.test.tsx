import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockAlerts = vi.hoisted(() => vi.fn());
const mockReport = vi.hoisted(() => vi.fn());
const mockChecks = vi.hoisted(() => vi.fn());
const mockHistory = vi.hoisted(() => vi.fn());
const mockUseGeneratedSets = vi.hoisted(() => vi.fn());
const mockUseDeleteGeneratedSet = vi.hoisted(() => vi.fn());
const mockUseCreateDrawAiExplanation = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/features/domains/draws/hooks", () => ({
  useGeneratedSets: (...args: unknown[]) => mockUseGeneratedSets(...args),
  useAddFavorite: () => ({ mutate: vi.fn() }),
  useCheckDrawSet: () => ({ data: { total: 500, first: "2020-01-01", last: "2026-01-01", counts: { "3+0": 10 } } }),
  useSetTicketAlert: () => mockAlerts(),
  useTicketComparison: (owner: string) => mockReport(owner),
  COMPARISON_WINDOWS: [20, 50, 100],
  useTicketDraws: (...args: unknown[]) => mockChecks(...args),
  useTicketSummary: () => ({}),
  useTicketHistory: (...args: unknown[]) => mockHistory(...args),
  useDeleteGeneratedSet: () => mockUseDeleteGeneratedSet(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsTicketsPage from "@/pages/draws/DrawsTicketsPage";

const draw = {
  id: "draw-10",
  game_id: "game-1",
  draw_system_id: 10,
  draw_date: "2026-06-27T20:00:00Z",
  main_numbers: [1, 3, 7, 10, 11, 12],
  special_numbers: [2],
};
const game = {
  id: "game-1",
  key: "test",
  name: "Gra testowa",
  main_numbers_count: 6,
  main_numbers_min: 1,
  main_numbers_max: 49,
  special_numbers_count: 1,
  special_numbers_min: 1,
  special_numbers_max: 10,
  draw_results: [draw],
};
const page = (
  <MemoryRouter>
    <DrawsTicketsPage />
  </MemoryRouter>
);
describe("DrawsTicketsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAlerts.mockReturnValue({ mutate: vi.fn() });
    mockChecks.mockReturnValue({ data: [game] });
    mockHistory.mockReturnValue({ data: [] });

    mockUseGeneratedSets.mockReturnValue({
      data: [
        {
          id: "set-1",
          user_id: "user-1",
          game_id: "game-1",
          generation_mode: "random",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [7],
          filters_json: {},
          ai_used: true,
          disclaimer_shown: true,
          comparison_group_id: null,
          created_at: "2026-06-26T00:00:00Z",
          updated_at: "2026-06-26T00:00:00Z",
          draw_games: { name: "Gra testowa" },
        },
      ],
      isLoading: false,
    });

    mockUseDeleteGeneratedSet.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });

    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: vi.fn(async () => undefined), isPending: false });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("otwiera statystyki na żądanie i pozwala porównać zestawy poza bieżącą stroną", () => {
    const ticket = mockUseGeneratedSets().data[0];
    const other = { ...game, name: "Druga gra", id: "game-2", draw_results: [] };
    const tickets = [
      ...Array.from({ length: 11 }, (_, i) => ({ ...ticket, id: "t" + i })),
      { ...ticket, game_id: other.id, id: "other" },
    ];
    mockReport.mockReturnValue({ data: { tickets, games: [game, other] } });
    render(page);
    expect(mockReport).not.toHaveBeenCalled();
    const open = screen.getByRole("button", { name: "Statystyki trafień" });
    fireEvent.click(open);
    expect(mockReport).toHaveBeenCalledWith("user-1");
    expect(screen.getByRole("button", { name: /Gra testowa.*11 z 11/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getAllByLabelText("Porównaj w pełnej historii")[0]);
    expect(screen.getByText(/500 losowań/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Starsze" }));
    expect(screen.getByText("6–10 z 11")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Druga gra/ }));
    expect(screen.getByText(/Brak potwierdzonych wyników/)).toBeVisible();
    expect(screen.queryByText("6–10 z 11")).toBeNull();
    fireEvent.click(open);
    expect(screen.queryByText("Porównanie kuponów")).toBeNull();
  });

  it("nie zastępuje błędu statystyk zerami i pozwala ponowić pobranie", () => {
    const refetch = vi.fn();
    mockReport.mockReturnValue({ isError: true, refetch });
    render(page);
    fireEvent.click(screen.getByRole("button", { name: "Statystyki trafień" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się porównać");
    fireEvent.click(screen.getByText("Spróbuj ponownie"));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("wymaga wybrania progu i umożliwia wyłączenie powiadomień dla jednego kuponu", () => {
    const mutate = vi.fn();
    mockAlerts.mockReturnValue({ mutate });
    const { rerender } = render(page);
    const select = screen.getByRole("combobox", { name: "Powiadomienia o trafieniach" });
    expect(select).toHaveValue("0");
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: "3" } });
    expect(mutate).toHaveBeenCalledWith({ id: "set-1", minHits: 3 });
    const ticket = mockUseGeneratedSets().data[0];
    mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, notify_from: ticket.created_at, notify_min_hits: 3 }] });
    rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(select).toHaveValue("3");
    fireEvent.change(select, { target: { value: "0" } });
    expect(mutate).toHaveBeenLastCalledWith({ id: "set-1", minHits: 0 });
  });

  it("pokazuje błąd zapisu powiadomień i zachowuje poprzednią wartość", () => {
    mockAlerts.mockReturnValue({ isError: true });
    render(page);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zmienić powiadomień");
    expect(screen.getByRole("combobox")).toHaveValue("0");
  });

  it("przelicza kwoty i niepełną sumę po uzupełnieniu progów", () => {
    const ticket = mockUseGeneratedSets().data[0];
    mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, special_numbers: [] }] });
    const result = {
      ...draw,
      main_numbers: [1, 2, 3, 7, 8, 9],
      special_numbers: [],
      draw_result_tiers: [{ tier_code: "4", currency: "PLN", prize_amount: 35 }],
    };
    const update = (amount: number | null) =>
      mockChecks.mockReturnValue({
        data: [
          {
            ...game,
            key: "lotto",
            special_numbers_count: 0,
            draw_results: [
              result,
              {
                ...result,
                id: "older",
                draw_system_id: 9,
                draw_date: "2026-06-26T21:00:00Z",
                draw_result_tiers: [{ tier_code: "4", currency: "PLN", prize_amount: amount }],
              },
            ],
          },
        ],
      });
    update(null);
    const { rerender } = render(page);
    expect(screen.getByText(/35,00/)).toBeVisible();
    fireEvent.click(screen.getByText("Poprzednie losowania"));
    expect(screen.getByText(/Brak kwoty/)).toBeVisible();
    fireEvent.click(screen.getByText("Podsumowanie od zapisu"));
    expect(screen.getByText(/Suma jest niepełna/)).toBeVisible();
    update(25.15);
    rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/60,15/)).toBeVisible();
    expect(screen.queryByText(/Suma jest niepełna/)).toBeNull();
  });

  it("automatycznie porównuje osobne pule i linkuje do właściwej gry", () => {
    render(page);
    expect(screen.getByText("Główne 2 z 6 · Dodatkowe 0 z 1")).toBeVisible();
    expect(screen.getAllByText("Trafiono")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /#10/ })).toHaveAttribute("href", "/draws/history?game_id=game-1&draw=10");
    expect(mockUseCreateDrawAiExplanation.mock.results[0].value.mutateAsync).not.toHaveBeenCalled();
  });

  it("nie przypisuje losowania z innej gry ani sprzed zapisu lub z tej samej chwili", () => {
    mockChecks.mockReturnValue({
      data: [
        {
          ...game,
          draw_results: [
            { ...draw, game_id: "other" },
            { ...draw, draw_date: "2026-06-26T02:00:00+02:00" },
            { ...draw, draw_date: "2026-06-25T23:59:59Z" },
          ],
        },
      ],
    });
    render(page);
    expect(screen.getByText(/Czekamy na pierwszy wynik/)).toBeVisible();
    expect(screen.queryByText(/Główne /)).toBeNull();
  });

  it("po weryfikacji odświeża trafienia, także gdy czekają jeszcze progi", () => {
    mockChecks.mockReturnValue({
      data: [{ ...game, draw_results: [{ ...draw, draw_result_reviews: { reason: "identity" } }] }],
    });
    const { rerender } = render(page);
    expect(screen.getByText("Wynik w trakcie weryfikacji")).toBeVisible();
    expect(screen.queryByText("Trafiono")).toBeNull();
    mockChecks.mockReturnValue({
      data: [{ ...game, draw_results: [{ ...draw, special_numbers: [7], draw_result_reviews: { reason: "tiers" } }] }],
    });
    rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("Główne 2 z 6 · Dodatkowe 1 z 1")).toBeVisible();
  });

  it("porównuje pojedynczy typ w Multi Multi z pełnym wynikiem", () => {
    const ticket = mockUseGeneratedSets().data[0];
    mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, main_numbers: [19], special_numbers: [] }] });
    mockChecks.mockReturnValue({
      data: [
        {
          ...game,
          key: "multi_multi",
          main_numbers_count: 20,
          main_numbers_max: 80,
          special_numbers_count: 0,
          draw_results: [{ ...draw, main_numbers: Array.from({ length: 20 }, (_, i) => i + 1), special_numbers: [19] }],
        },
      ],
    });
    render(page);
    expect(screen.getByText("Trafienia 1 z 1")).toBeVisible();
    expect(screen.getAllByText("Trafiono")).toHaveLength(1);
  });

  it.each([{ main_numbers: [1, 1, 2, 3, 4, 5] }, { main_numbers: [0, 1, 2, 3, 4, 5] }, { main_numbers: [1, 2, 3] }])(
    "nie wylicza trafień dla niepoprawnego zestawu %j",
    ({ main_numbers }) => {
      const ticket = mockUseGeneratedSets().data[0];
      mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, main_numbers }] });
      render(page);
      expect(screen.getByText(/Nie można sprawdzić/)).toBeVisible();
      expect(screen.queryByText("Trafiono")).toBeNull();
    },
  );

  it("udostępnia także kupony po pierwszych 50 i wraca po usunięciu ostatniego", async () => {
    const ticket = mockUseGeneratedSets().data[0];
    const all = Array.from({ length: 51 }, (_, i) => ({ ...ticket, id: "ticket-" + i }));
    mockUseGeneratedSets.mockImplementation((limit, offset) => ({ data: all.slice(offset, offset + limit) }));
    render(page);
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText("Starsze kupony"));
    expect(mockUseGeneratedSets).toHaveBeenLastCalledWith(11, 50);
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("Starsze kupony")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Usuń kupon ticket-50"));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(await screen.findByText("Strona 5")).toBeVisible();
    expect(mockUseGeneratedSets).toHaveBeenLastCalledWith(11, 40);
  });

  it("pokazuje wcześniejsze losowania i obsługuje stronicowanie", () => {
    const draws = Array.from({ length: 7 }, (_, i) => ({ ...draw, id: String(i), draw_system_id: 10 - i }));
    mockChecks.mockReturnValue({ data: [{ ...game, draw_results: draws }] });
    mockHistory.mockReturnValue({ data: [draws[6]] });
    const { rerender } = render(page);
    fireEvent.click(screen.getByRole("button", { name: "Poprzednie losowania" }));
    expect(screen.getAllByRole("link")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Starsze" }));
    expect(mockHistory).toHaveBeenLastCalledWith(expect.objectContaining({ id: "set-1" }), draws[0], 1, true);
    expect(screen.getByRole("link", { name: /#4/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Starsze" })).toBeDisabled();

    const latest = { ...draw, id: "new", draw_system_id: 11, draw_date: "2026-06-28T20:00:00Z" };
    mockChecks.mockReturnValue({ data: [{ ...game, draw_results: [latest, ...draws] }] });
    rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(mockHistory).toHaveBeenLastCalledWith(expect.objectContaining({ id: "set-1" }), draws[0], 1, true);
    expect(screen.getByRole("link", { name: /#11/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /#4/ })).toBeVisible();
    fireEvent.click(screen.getByText("Pokaż aktualną historię"));
    expect(screen.getByRole("link", { name: /#10/ })).toBeVisible();
    expect(screen.queryByRole("link", { name: /#4/ })).toBeNull();
  });

  it("błąd wyników nie udaje zera trafień i pozwala ponowić pobranie", () => {
    const refetch = vi.fn();
    mockChecks.mockReturnValue({ data: [game], isError: true, refetch });
    render(page);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.queryByText(/Główne /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("nie pokazuje pustej listy po błędzie pobierania kuponów", () => {
    mockUseGeneratedSets.mockReturnValue({ isError: true, refetch: vi.fn() });
    render(page);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się pobrać kuponów");
    expect(screen.queryByText("Brak zapisanych kuponów")).toBeNull();
  });

  it("opens the ticket in generator and journal", () => {
    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Użyj w generatorze" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz w dzienniku" }));

    expect(mockNavigate).toHaveBeenNthCalledWith(1, "/draws/generator?game_id=game-1&numbers=1,2,3,4,5,6&special=7");
    expect(mockNavigate).toHaveBeenNthCalledWith(
      2,
      "/draws/plays?game_id=game-1&numbers=1%2C2%2C3%2C4%2C5%2C6&special=7&ticket=set-1",
    );
  });

  it("confirms and deletes a ticket", async () => {
    const deleteGeneratedSet = vi.fn(async () => undefined);
    mockUseDeleteGeneratedSet.mockReturnValue({
      mutateAsync: deleteGeneratedSet,
      isPending: false,
    });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText("Usuń kupon set-1"));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));

    await waitFor(() => {
      expect(deleteGeneratedSet).toHaveBeenCalledWith("set-1");
    });
  });

  const consent = () => screen.getAllByRole("checkbox", { name: /Zgadzam/ });
  const explain = () => screen.getAllByRole("button", { name: "Wyjaśnij AI" });
  it("11 kuponów z różnych gier nie współdzieli zgody", () => {
    const ticket = mockUseGeneratedSets().data[0];
    const all = Array.from({ length: 11 }, (_, i) => ({ ...ticket, id: "s" + i, game_id: "g" + i }));
    mockUseGeneratedSets.mockImplementation((limit, offset) => ({ data: all.slice(offset, offset + limit) }));
    render(page);
    fireEvent.click(consent()[0]);
    expect(explain()[0]).toBeEnabled();
    fireEvent.click(screen.getByText("Starsze kupony"));
    expect(consent()[0]).not.toBeChecked();
    expect(explain()[0]).toBeDisabled();
    fireEvent.click(explain()[0]);
    expect(mockUseCreateDrawAiExplanation().mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Nowsze kupony"));
    expect(explain()[0]).toBeDisabled();
    fireEvent.click(consent()[0]);
    fireEvent.click(consent()[1]);
    expect(explain()[0]).toBeDisabled();
    expect(explain()[1]).toBeEnabled();
  });
  it("unieważnia zgodę po zmianie treści, odświeżeniu i usunięciu", async () => {
    const ticket = mockUseGeneratedSets().data[0];
    const view = render(page);
    fireEvent.click(consent()[0]);
    mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, main_numbers: [8] }] });
    view.rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(explain()[0]).toBeDisabled();
    fireEvent.click(consent()[0]);
    mockUseGeneratedSets.mockReturnValue({ data: [{ ...ticket, main_numbers: [8] }], dataUpdatedAt: 2 });
    view.rerender(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );
    expect(explain()[0]).toBeDisabled();
    fireEvent.click(consent()[0]);
    fireEvent.click(screen.getByLabelText("Usuń kupon set-1"));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(explain()[0]).toBeDisabled());
  });
  it("błąd zużywa zgodę i wymaga ponownego zaznaczenia", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({});
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: send });
    render(page);
    fireEvent.click(consent()[0]);
    fireEvent.click(explain()[0]);
    await waitFor(() => expect(explain()[0]).toBeDisabled());
    fireEvent.click(explain()[0]);
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.click(consent()[0]);
    fireEvent.click(explain()[0]);
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send).toHaveBeenLastCalledWith({ kind: "generated_set", source_id: "set-1", consent_given: true });
  });

  it("creates an AI explanation for a saved ticket", async () => {
    const explainMutate = vi.fn(async () => undefined);
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: explainMutate, isPending: false });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Zgadzam/ }));
    fireEvent.click(screen.getByRole("button", { name: "Wyjaśnij AI" }));

    await waitFor(() => {
      expect(explainMutate).toHaveBeenCalledWith({ kind: "generated_set", source_id: "set-1", consent_given: true });
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });

  it("hides AI actions when permission is missing", () => {
    mockUseHasPermission.mockReturnValue({ allowed: false, loading: false });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: "Wyjaśnij AI" })).not.toBeInTheDocument();
  });
});
