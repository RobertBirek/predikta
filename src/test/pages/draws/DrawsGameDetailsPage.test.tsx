import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawSchedules = vi.hoisted(() => vi.fn());
const mockUseDrawLatestResults = vi.hoisted(() => vi.fn());
const mockUseDrawGameInfos = vi.hoisted(() => vi.fn());
const mockUseDrawJackpotSnapshots = vi.hoisted(() => vi.fn());
const mockUseDrawHighestWins = vi.hoisted(() => vi.fn());
const mockUseDrawAiConsent = vi.hoisted(() => vi.fn());
const mockUseCreateDrawAiExplanation = vi.hoisted(() => vi.fn());
const mockUseDrawResults = vi.hoisted(() => vi.fn());
const mockUseDrawAiExplanations = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
const notice = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: notice }));

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawSchedules: (...args: unknown[]) => mockUseDrawSchedules(...args),
  useDrawLatestResults: (...args: unknown[]) => mockUseDrawLatestResults(...args),
  useDrawGameInfos: () => mockUseDrawGameInfos(),
  useDrawJackpotSnapshots: (...args: unknown[]) => mockUseDrawJackpotSnapshots(...args),
  useDrawHighestWins: (...args: unknown[]) => mockUseDrawHighestWins(...args),
  useDrawResults: (...args: unknown[]) => mockUseDrawResults(...args),
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
  useDrawAiExplanations: (...args: unknown[]) => mockUseDrawAiExplanations(...args),
  useDrawSubscription: (..._args: unknown[]) => ({ data: null }),
  useToggleDrawSubscription: () => ({ mutate: vi.fn(), mutateAsync: save }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsGameDetailsPage from "@/pages/draws/DrawsGameDetailsPage";

describe("DrawsGameDetailsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_count: 6,
          main_numbers_max: 49,
          special_numbers_count: 1,
          special_numbers_min: 1,
          special_numbers_max: 10,
          timezone: "Europe/Warsaw",
          is_active: true,
          rules_summary: "Zasady testowe",
          ui_order: 1,
        },
      ],
      isLoading: false,
    });

    mockUseDrawSchedules.mockReturnValue({
      data: [
        { id: "schedule-1", day_of_week: 1, draw_time: "20:00" },
        { id: "schedule-2", day_of_week: 4, draw_time: "20:00" },
      ],
      isLoading: false,
    });

    mockUseDrawResults.mockReturnValue({
      data: { data: [] },
      isLoading: false,
    });

    mockUseDrawAiExplanations.mockReturnValue({
      data: [],
      isLoading: false,
    });

    mockUseDrawLatestResults.mockReturnValue({
      data: [
        {
          id: "result-1",
          draw_system_id: 1,
          draw_date: "2026-06-26T00:00:00Z",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [7],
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
      ],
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

    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseCreateDrawAiExplanation.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("nie potwierdza włączenia subskrypcji po błędzie zapisu", async () => {
    save.mockRejectedValueOnce(new Error("internal details"));
    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: /subskrybuj nowe wyniki/i });
    fireEvent.click(button);
    await waitFor(() => expect(notice.error).toHaveBeenCalledWith(expect.stringMatching(/subskrypcji/i)));
    expect(notice.success).not.toHaveBeenCalled();
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("pokazuje błąd i ponowienie odczytu wyników w szczegółach gry", () => {
    const refetch = vi.fn();
    mockUseDrawLatestResults.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/wyników/);
    fireEvent.click(screen.getByRole("button", { name: /ponów/i }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("odróżnia niedostępny katalog od nieznanej gry", () => {
    const refetch = vi.fn();
    mockUseDrawGames.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText("Nie znaleziono gry")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ponów/i }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("shows schedule, rules and latest results for a game", () => {
    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Gra testowa")).toBeInTheDocument();
    expect(screen.getByText("Harmonogram")).toBeInTheDocument();
    expect(screen.getAllByText(/Zasady testowe/).length).toBeGreaterThan(0);
    expect(screen.getByText("Pon.")).toBeInTheDocument();
    expect(screen.getByText("Czw.")).toBeInTheDocument();
    expect(screen.getByText("Jackpot")).toBeInTheDocument();
    expect(screen.getByText(/1, 2, 3, 4, 5, 6/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wyjaśnij AI" })).toBeInTheDocument();
  });

  it("navigates to AI panel after explanation", async () => {
    const mutateAsync = vi.fn(async () => undefined);
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync, isPending: false });

    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    screen.getByRole("button", { name: "Wyjaśnij AI" }).click();

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({ kind: "result", source_id: "result-1", consent_given: true });
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });

  it("renders interval schedule labels with full time windows", () => {
    mockUseDrawSchedules.mockReturnValue({
      data: [{ id: "schedule-1", day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByText(/06:34 - 23:54 co 4 min/).length).toBeGreaterThan(0);
  });

  it("renders jackpot snapshot and highest win summary", () => {
    render(
      <MemoryRouter initialEntries={["/draws/games/game-1"]}>
        <Routes>
          <Route path="/draws/games/:gameId" element={<DrawsGameDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("3 zł za zakład")).toBeInTheDocument();
    expect(screen.getByText("Aktualna kumulacja")).toBeInTheDocument();
    expect(screen.getAllByText(/12\s?000\s?000,00\s?zł/).length).toBeGreaterThan(0);
    expect(screen.getByText("Najwyższa wygrana")).toBeInTheDocument();
  });
});
