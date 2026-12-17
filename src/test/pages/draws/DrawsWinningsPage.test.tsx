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

  it("renders prize summary and jackpot badge", () => {
    render(
      <MemoryRouter>
        <DrawsWinningsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Losowania z wygraną")).toBeInTheDocument();
    expect(screen.getByText("Losowania z wygraną").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText(/5[\s\u00a0]009[\s\u00a0]600,00[\s\u00a0]zł/)).toBeInTheDocument();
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

    expect(screen.getByText("Aktualna kumulacja")).toBeInTheDocument();
    expect(screen.getAllByText(/12\s?000\s?000,00\s?zł/).length).toBeGreaterThan(0);
    expect(screen.getByText("Najwyższa wygrana")).toBeInTheDocument();
    expect(screen.getByText("Warszawa")).toBeInTheDocument();
    expect(screen.getByText("Cena i losowania")).toBeInTheDocument();
    expect(screen.getByText("3 zł za zakład")).toBeInTheDocument();
    expect(screen.getByText("Wypłaty według dostępnych progów")).toBeInTheDocument();
  });
});
