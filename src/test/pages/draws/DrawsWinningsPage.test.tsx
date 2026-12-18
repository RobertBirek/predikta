import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawGameInfos = vi.hoisted(() => vi.fn());
const mockUseDrawResults = vi.hoisted(() => vi.fn());
const mockUseDrawJackpotSnapshots = vi.hoisted(() => vi.fn());
const mockUseDrawHighestWins = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawGameInfos: () => mockUseDrawGameInfos(),
  useLatestDrawPerGame: () => mockUseDrawResults(null),
  useDrawResults: (...args: unknown[]) => mockUseDrawResults(...args),
  useDrawJackpotSnapshots: (...args: unknown[]) => mockUseDrawJackpotSnapshots(...args),
  useDrawHighestWins: (...args: unknown[]) => mockUseDrawHighestWins(...args),
}));

import DrawsWinningsPage from "@/pages/draws/DrawsWinningsPage";

describe("DrawsWinningsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const allResults = [
      {
        id: "result-1",
        game_id: "game-1",
        draw_games: { name: "Gra testowa" },
        draw_system_id: 1,
        draw_date: "2026-06-26T00:00:00Z",
        main_numbers: [1, 2, 3, 4, 5, 6],
        special_numbers: [],
        draw_result_tiers: [
          {
            id: "tier-1",
            tier_label: "Jackpot",
            tier_code: "jackpot",
            winners_count: 1,
            prize_amount: 5000000,
            currency: "PLN",
          },
        ],
      },
      {
        id: "result-2",
        game_id: "game-2",
        draw_games: { name: "Druga gra" },
        draw_system_id: 2,
        draw_date: "2026-06-25T00:00:00Z",
        main_numbers: [7, 8, 9, 10, 11, 12],
        special_numbers: [13],
        draw_result_tiers: [
          {
            id: "tier-2",
            tier_label: "Druga nagroda",
            tier_code: "2",
            winners_count: 8,
            prize_amount: 1200,
            currency: "PLN",
          },
        ],
      },
    ];

    mockUseDrawGames.mockReturnValue({
      data: [
        { id: "game-1", name: "Gra testowa" },
        { id: "game-2", name: "Druga gra" },
      ],
    });

    mockUseDrawResults.mockImplementation((gameId?: string | null) => ({
      data: {
        data: gameId ? allResults.filter((result) => result.game_id === gameId) : allResults,
      },
      isLoading: false,
    }));

    mockUseDrawGameInfos.mockImplementation(() => ({
      data: [
        {
          game_id: "game-1",
          external_game_type: "Lotto",
          coupon_price_text: "3 zł za zakład",
          draws_label: "Wtorki, czwartki i soboty",
        },
      ],
    }));

    mockUseDrawJackpotSnapshots.mockImplementation((gameId?: string | null) => ({
      data: [
        {
          id: "jackpot-1",
          game_id: gameId ?? "game-1",
          snapshot_at: "2026-06-27T10:00:00Z",
          next_draw_at: "2026-06-27T18:00:00Z",
          jackpot_value: 12000000,
          jackpot_plus_value: 1000000,
          source_ref: "snapshot-1",
          raw_payload: {},
          created_at: "2026-06-27T10:00:00Z",
        },
      ],
    }));

    mockUseDrawHighestWins.mockImplementation((gameId?: string | null) => ({
      data: [
        {
          id: "highest-2",
          game_id: gameId ?? "game-1",
          external_game_type: "Lotto",
          win_date_utc: "2026-06-25T18:00:00Z",
          amount_fixed: 5000000,
          bonus: 0,
          place: "Gdańsk",
          address: "ul. Mniejsza 2",
          rank: "II stopień",
          source_ref: "highest-2",
          raw_payload: {},
          created_at: "2026-06-27T10:00:00Z",
        },
        {
          id: "highest-1",
          game_id: gameId ?? "game-1",
          external_game_type: "Lotto",
          win_date_utc: "2026-06-20T18:00:00Z",
          amount_fixed: 12000000,
          bonus: 0,
          place: "Warszawa",
          address: "ul. Testowa 1",
          rank: "I stopień",
          source_ref: "highest-1",
          raw_payload: {},
          created_at: "2026-06-27T10:00:00Z",
        },
      ],
    }));
  });

  it("shows the summary and only labels explicitly provided by the source", () => {
    render(
      <MemoryRouter>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Losowania z wygraną")).toBeInTheDocument();
    expect(screen.getByText("Losowania z wygraną").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText(/5[\s\u00a0]009[\s\u00a0]600,00[\s\u00a0]zł/)).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Progi wygranych Gra testowa #1" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Historia losowania Gra testowa #1" })).toHaveAttribute(
      "href",
      "/draws/history?game_id=game-1&draw=1",
    );
    expect(screen.getAllByText("Jackpot").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Gra testowa").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Druga gra").length).toBeGreaterThan(0);
  });

  it("filters to selected game", async () => {
    render(
      <MemoryRouter>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    await waitFor(() => {
      expect(screen.queryByText("#2")).not.toBeInTheDocument();
    });
  });

  it("renders latest jackpot and highest win", () => {
    render(
      <MemoryRouter>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    expect(screen.getByText("Ostatnia kumulacja")).toBeInTheDocument();
    expect(screen.getAllByText(/12\s?000\s?000,00\s?zł/).length).toBeGreaterThan(0);
    expect(screen.getByText("Najwyższa wygrana")).toBeInTheDocument();
    expect(screen.getByText("Warszawa")).toBeInTheDocument();
    expect(screen.getByText("Cena i losowania")).toBeInTheDocument();
    expect(screen.getByText("3 zł za zakład")).toBeInTheDocument();
    expect(screen.getByText("Wypłaty według dostępnych progów")).toBeInTheDocument();
  });

  it("distinguishes zero winners, unknown amounts, missing data and review", () => {
    const base = {
      draw_date: "2026-06-26T22:15:00Z",
      synced_at: "2026-06-26T22:20:00Z",
      game_id: "game-1",
      main_numbers: [1, 2],
      draw_games: { name: "Gra testowa" },
    };
    const tier = {
      id: "t",
      tier_label: "Stopień 10",
      updated_at: "2026-06-26T23:15:00Z",
      tier_code: "10",
      winners_count: 0,
      prize_amount: 100,
      currency: "PLN",
    };
    mockUseDrawResults.mockReturnValue({
      data: {
        data: [
          { ...base, id: "a", draw_system_id: 3, draw_result_tiers: [tier] },
          {
            ...base,
            id: "b",
            draw_system_id: 4,
            draw_result_tiers: [{ ...tier, winners_count: 2, prize_amount: null }],
          },
          { ...base, id: "c", draw_system_id: 5, draw_result_tiers: [] },
          { ...base, id: "d", draw_system_id: 6, draw_result_tiers: [], draw_result_reviews: { reason: "tiers" } },
        ],
      },
    });
    render(
      <MemoryRouter initialEntries={["/?game_id=game-1"]}>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Ostatni zapis progów/)[0]).toHaveTextContent("01:15");
    expect(screen.getAllByText(/Wynik pobrano/)[0]).toHaveTextContent("00:20");
    expect(screen.getByText("0 wygranych w dostępnych progach")).toBeVisible();
    expect(screen.getByText("Brak danych o kwotach")).toBeVisible();
    expect(screen.getByText("Brak danych o progach wygranych")).toBeVisible();
    expect(screen.getByText("Progi w trakcie weryfikacji")).toBeVisible();
    expect(screen.getByText("Co najmniej 1")).toBeVisible();
    expect(screen.getByText("Niepełne dane")).toBeVisible();
    expect(screen.getByText("Pełne dane w PLN dla 1 z 4 losowań")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Progi wygranych Gra testowa #4" }));
    expect(screen.getByRole("cell", { name: "2" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "—" })).toBeVisible();
    expect(screen.queryByText("Jackpot")).toBeNull();
    expect(screen.queryByText("Brak wygranych")).toBeNull();
  });

  it("allows retry after a failed overview query", () => {
    const refetch = vi.fn();
    mockUseDrawResults.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
