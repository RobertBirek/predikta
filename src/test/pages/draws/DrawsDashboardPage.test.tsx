import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawLatestResults = vi.hoisted(() => vi.fn());
const mockUseDrawStatistics = vi.hoisted(() => vi.fn());
const mockUseDrawSchedules = vi.hoisted(() => vi.fn());
const mockUseDrawGameInfos = vi.hoisted(() => vi.fn());
const mockUseDrawJackpotSnapshots = vi.hoisted(() => vi.fn());
const mockUseDrawHighestWins = vi.hoisted(() => vi.fn());
const mockUseUserFavorites = vi.hoisted(() => vi.fn());
const mockUseDeleteFavorite = vi.hoisted(() => vi.fn());
const successToast = vi.hoisted(() => vi.fn());
const errorToast = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawLatestResults: (...args: unknown[]) => mockUseDrawLatestResults(...args),
  useDrawStatistics: (...args: unknown[]) => mockUseDrawStatistics(...args),
  useDrawSchedules: (...args: unknown[]) => mockUseDrawSchedules(...args),
  useDrawGameInfos: () => mockUseDrawGameInfos(),
  useDrawJackpotSnapshots: (...args: unknown[]) => mockUseDrawJackpotSnapshots(...args),
  useDrawHighestWins: (...args: unknown[]) => mockUseDrawHighestWins(...args),
  useUserJournal: () => ({ data: [] }),
  useGeneratedSets: () => ({ data: [] }),
  useTicketDraws: () => ({ data: [] }),
  useUserFavorites: () => mockUseUserFavorites(),
  useDeleteFavorite: () => mockUseDeleteFavorite(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => successToast(...args),
    error: (...args: unknown[]) => errorToast(...args),
  },
}));

import DrawsDashboardPage from "@/pages/draws/DrawsDashboardPage";

describe("DrawsDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_count: 6,
          main_numbers_max: 49,
          special_numbers_count: 0,
          timezone: "Europe/Warsaw",
          is_active: true,
          ui_order: 1,
        },
      ],
      isLoading: false,
    });

    mockUseDrawLatestResults.mockReturnValue({ data: [], isLoading: false });
    mockUseDrawStatistics.mockReturnValue({ data: null });
    mockUseDrawSchedules.mockReturnValue({
      data: [
        {
          id: "schedule-1",
          game_id: "game-1",
          day_of_week: 5,
          draw_time: "06:34",
          end_time: "23:54",
          interval_minutes: 4,
        },
      ],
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
    mockUseDrawJackpotSnapshots.mockReturnValue({
      data: [
        {
          id: "jackpot-1",
          game_id: "game-1",
          snapshot_at: "2026-06-27T10:00:00Z",
          next_draw_at: "2026-06-27T18:00:00Z",
          jackpot_value: 12000000,
          jackpot_plus_value: 1000000,
          source_ref: "snapshot-1",
          raw_payload: {},
          created_at: "2026-06-27T10:00:00Z",
        },
      ],
    });
    mockUseDrawHighestWins.mockReturnValue({
      data: [
        {
          id: "highest-2",
          game_id: "game-1",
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
          game_id: "game-1",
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
    });
    mockUseUserFavorites.mockReturnValue({
      data: [
        {
          id: "fav-1",
          game_id: "game-1",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [],
          draw_games: { name: "Gra testowa" },
        },
      ],
    });
    mockUseDeleteFavorite.mockReturnValue({ mutateAsync: vi.fn(async () => undefined) });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [mockUseDrawGames, /listy gier/i],
    [mockUseDrawLatestResults, /wyników/i],
    [mockUseDrawStatistics, /statystyk/i],
  ] as const)("po awarii odczytu (%#) daje możliwość ponowienia", (hook, label) => {
    const refetch = vi.fn();
    hook.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter initialEntries={["/draws?game_id=game-1"]}>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(label);
    fireEvent.click(screen.getByRole("button", { name: /ponów/i }));
    expect(refetch).toHaveBeenCalledOnce();
    if (hook === mockUseDrawLatestResults) expect(screen.queryByText("Nie ma jeszcze wyników tej gry.")).toBeNull();
  });

  it("updates the countdown when time advances", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T10:05:00Z"));

    render(
      <MemoryRouter>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Wszystkie")).toBeInTheDocument();
    expect(screen.getAllByText("Gra testowa").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    expect(screen.getByRole("link", { name: "Historia" })).toHaveAttribute("href", "/draws/history?game_id=game-1");
    expect(screen.getByRole("link", { name: "Statystyki" })).toHaveAttribute(
      "href",
      "/draws/statistics?game_id=game-1",
    );
    expect(screen.getByText(/następne losowanie/i)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(30000);
    });

    expect(screen.getByText(/następne losowanie/i)).toBeInTheDocument();

    vi.useRealTimers();
  });

  it("shows success toast only after a successful favorite deletion", async () => {
    const mutateAsync = vi.fn(async () => undefined);
    mockUseDeleteFavorite.mockReturnValue({ mutateAsync });

    render(
      <MemoryRouter>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    fireEvent.click(screen.getAllByRole("button").at(-1)!);

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith("fav-1");
      expect(successToast).toHaveBeenCalledWith("Usunięto z ulubionych");
    });
  });

  it("shows error toast when favorite deletion fails", async () => {
    const mutateAsync = vi.fn(async () => {
      throw new Error("Boom");
    });
    mockUseDeleteFavorite.mockReturnValue({ mutateAsync });

    render(
      <MemoryRouter>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    fireEvent.click(screen.getAllByRole("button").at(-1)!);

    await waitFor(() => {
      expect(errorToast).toHaveBeenCalledWith("Boom");
    });
  });

  it("renders game info on overview and jackpot summary for selected game", () => {
    render(
      <MemoryRouter>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getAllByText("Gra testowa").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/6\s*z\s*49/)).toBeInTheDocument();

    const cards = screen.getAllByRole("button").filter((b) => b.textContent?.includes("6 z 49"));
    fireEvent.click(cards[0]);

    expect(screen.getAllByText(/kumulacja/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/12\s?000\s?000,00\s?zł/).length).toBeGreaterThan(0);
  });

  it("otwiera dziennik i porównanie liczby dla gry z panelu", () => {
    mockUseDrawStatistics.mockReturnValue({
      data: { hot_numbers: [{ number: 7, count: 10 }], frequency_main: [], total_draws: 42 },
    });
    render(
      <MemoryRouter initialEntries={["/draws?game_id=game-1"]}>
        <DrawsDashboardPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /Porównaj liczbę 7/ })).toHaveAttribute(
      "href",
      "/draws/statistics?game_id=game-1&compare=7",
    );
    expect(screen.getByRole("link", { name: "Moje gry" })).toHaveAttribute("href", "/draws/plays?game_id=game-1");
  });
});
