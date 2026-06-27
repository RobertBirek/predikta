import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawSchedules = vi.hoisted(() => vi.fn());
const mockUseDrawGameInfos = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawSchedules: (...args: unknown[]) => mockUseDrawSchedules(...args),
  useDrawGameInfos: () => mockUseDrawGameInfos(),
}));

import DrawsGamesPage from "@/pages/draws/DrawsGamesPage";

describe("DrawsGamesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_count: 6,
          main_numbers_max: 49,
          special_numbers_count: 0,
          special_numbers_min: null,
          special_numbers_max: null,
          timezone: "Europe/Warsaw",
          is_active: true,
          rules_summary: "Zasady testowe",
          ui_order: 1,
        },
      ],
      isLoading: false,
    });

    mockUseDrawSchedules.mockReturnValue({
      data: [{ id: "schedule-1", game_id: "game-1", day_of_week: 1, draw_time: "20:00", is_active: true }],
      isLoading: false,
    });

    mockUseDrawGameInfos.mockReturnValue({
      data: [
        {
          game_id: "game-1",
          external_game_type: "Lotto",
          coupon_price_text: "3 zł za zakład",
          draws_label: "Wtorki, czwartki i soboty",
          next_draw_at: "2026-06-27T18:00:00Z",
          closest_prize_value: 3000000,
          closest_prize_pool_type: "main",
          play_site_path: "/lotto",
          raw_payload: {},
          synced_at: "2026-06-27T10:00:00Z",
          created_at: "2026-06-27T10:00:00Z",
          updated_at: "2026-06-27T10:00:00Z",
        },
      ],
    });
  });

  it("renders game cards with detail links", () => {
    render(
      <MemoryRouter>
        <DrawsGamesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Gry i harmonogramy")).toBeInTheDocument();
    expect(screen.getByText("Gra testowa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gra testowa/i })).toHaveAttribute("href", "/draws/games/game-1");
    expect(screen.getByText(/Pon\./)).toBeInTheDocument();
    expect(screen.getByText("20:00")).toBeInTheDocument();
  });

  it("renders interval schedule labels with full time windows", () => {
    mockUseDrawSchedules.mockReturnValue({
      data: [
        {
          id: "schedule-1",
          game_id: "game-1",
          day_of_week: 1,
          draw_time: "06:34",
          end_time: "23:54",
          interval_minutes: 4,
          is_active: true,
        },
      ],
      isLoading: false,
    });

    render(
      <MemoryRouter>
        <DrawsGamesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/06:34 - 23:54 co 4 min/)).toBeInTheDocument();
  });

  it("renders coupon price and draw label on game cards", () => {
    render(
      <MemoryRouter>
        <DrawsGamesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("3 zł za zakład")).toBeInTheDocument();
    expect(screen.getByText("Wtorki, czwartki i soboty")).toBeInTheDocument();
  });
});
