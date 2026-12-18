import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawResults = vi.hoisted(() => vi.fn());
const mockUseDrawAiConsent = vi.hoisted(() => vi.fn());
const mockUseCreateDrawAiExplanation = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawResults: (...args: unknown[]) => mockUseDrawResults(...args),
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

import DrawsHistoryPage from "@/pages/draws/DrawsHistoryPage";

describe("DrawsHistoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [{ id: "game-1", name: "Gra testowa" }],
    });

    mockUseDrawResults.mockReturnValue({
      data: {
        data: [
          {
            id: "result-1",
            game_id: "game-1",
            source_type: "api_sync",
            source_ref: "lotto.pl:Lotto",
            synced_at: "2026-06-26T01:15:00Z",
            draw_system_id: 42,
            draw_date: "2026-06-26T00:00:00Z",
            main_numbers: [1, 2, 3, 4, 5, 6],
            special_numbers: [7],
            draw_result_tiers: [
              {
                id: "tier-1",
                tier_label: "Jackpot",
                winners_count: 1,
                prize_amount: 5000000,
                currency: "PLN",
              },
            ],
          },
        ],
      },
      isLoading: false,
    });

    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseCreateDrawAiExplanation.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("opens a result and creates an AI explanation", async () => {
    const mutateAsync = vi.fn(async () => undefined);
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync, isPending: false });

    render(
      <MemoryRouter>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /26\.06\.2026/ }));

    expect(screen.getByText("LOTTO OpenAPI")).toBeVisible();
    expect(screen.getByText(/03:15/)).toBeVisible();
    // Czekamy na pojawienie się przycisku "Wyjaśnij AI" po rozwinięciu karty,
    // zamiast klikać od razu — eliminuje race condition pod obciążeniem.
    const explainButton = await screen.findByRole("button", { name: "Wyjaśnij AI" });
    fireEvent.click(explainButton);

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({ kind: "result", source_id: "result-1", consent_given: true });
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });
  it("odczytuje grę i numer z adresu oraz zachowuje warszawską dobę zmiany czasu", () => {
    render(
      <MemoryRouter initialEntries={["/draws/history?game_id=game-1&draw=42&from=2026-03-29&to=2026-03-29"]}>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );
    expect(mockUseDrawResults).toHaveBeenLastCalledWith(
      "game-1",
      21,
      0,
      "2026-03-28T23:00:00.000Z",
      "2026-03-29T22:00:00.000Z",
      true,
      expect.objectContaining({ enabled: true, drawNumber: 42 }),
    );
    expect(screen.getByRole("button", { name: "Gra testowa" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
    expect(screen.getByLabelText("Numer losowania")).toHaveValue("");
    expect(screen.getByLabelText("Data od")).toHaveValue("");
    expect(mockUseDrawResults.mock.lastCall?.[0]).toBeNull();
  });

  it("rozróżnia gry o tym samym numerze i blokuje AI dla wyniku w weryfikacji", () => {
    const row = { draw_system_id: 42, draw_date: "2026-06-26T00:00:00Z", main_numbers: [2, 7], special_numbers: [] };
    mockUseDrawResults.mockReturnValue({
      data: {
        data: [
          { ...row, id: "r1", game_id: "a", draw_games: { name: "Lotto" } },
          {
            ...row,
            id: "r2",
            game_id: "b",
            draw_games: { name: "Lotto Plus" },
            draw_result_reviews: { reason: "historical" },
          },
        ],
      },
    });
    render(
      <MemoryRouter>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("#42")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Lotto Plus.*#42/ }));
    expect(screen.queryByRole("button", { name: "Wyjaśnij AI" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Lotto #42/ }));
    expect(screen.getByText("Brak danych o wygranych dla tego losowania.")).toBeVisible();
  });

  it("wyszukuje dokładny numer, odrzuca zły zakres i zeruje stronę", () => {
    render(
      <MemoryRouter initialEntries={["/draws/history?page=5"]}>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Data od"), { target: { value: "2026-04-04" } });
    fireEvent.change(screen.getByLabelText("Data do"), { target: { value: "2026-04-03" } });
    fireEvent.click(screen.getByRole("button", { name: "Szukaj" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Data początkowa");
    fireEvent.change(screen.getByLabelText("Data do"), { target: { value: "2026-04-04" } });
    fireEvent.change(screen.getByLabelText("Numer losowania"), { target: { value: "#5064" } });
    fireEvent.click(screen.getByRole("button", { name: "Szukaj" }));
    expect(mockUseDrawResults.mock.lastCall?.[2]).toBe(0);
    expect(mockUseDrawResults.mock.lastCall?.[6]).toMatchObject({ drawNumber: 5064 });
  });

  it.each(["draw=0", "draw=2e3", "from=2026-02-31", "page=-1", "game_id=obca"])(
    "blokuje błędne zapytanie %s",
    (search) => {
      render(
        <MemoryRouter initialEntries={["/draws/history?" + search]}>
          <DrawsHistoryPage />
        </MemoryRouter>,
      );
      expect(mockUseDrawResults.mock.lastCall?.[6].enabled).toBe(false);
      expect(screen.getByRole("alert")).toBeVisible();
    },
  );

  it("odróżnia błąd pobierania od pustej strony", () => {
    const refetch = vi.fn();
    mockUseDrawResults.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Brak wyników")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("nie proponuje pustej strony po dokładnie 20 wynikach", () => {
    mockUseDrawResults.mockReturnValue({
      data: {
        data: Array.from({ length: 20 }, (_, i) => ({
          id: String(i),
          game_id: "a",
          draw_system_id: i + 1,
          draw_date: "2026-06-26T00:00:00Z",
          main_numbers: [1],
          special_numbers: [],
        })),
      },
    });
    render(
      <MemoryRouter>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("article")).toHaveLength(20);
    expect(screen.queryByRole("button", { name: "Następna" })).not.toBeInTheDocument();
  });
});
