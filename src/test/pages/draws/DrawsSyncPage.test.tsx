import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawSyncJobs = vi.hoisted(() => vi.fn());
const mockUseTriggerSync = vi.hoisted(() => vi.fn());
const mockUseTriggerCurrentSync = vi.hoisted(() => vi.fn());
const mockUseTriggerPrizeSync = vi.hoisted(() => vi.fn());
const mockUseTriggerJackpotSync = vi.hoisted(() => vi.fn());
const mockUseTriggerHighestWinsSync = vi.hoisted(() => vi.fn());
const mockUseCheckGaps = vi.hoisted(() => vi.fn());
vi.mock("@/components/draws/ReviewCenter", () => ({ ReviewCenter: () => null }));

const triggerSyncMutateAsync = vi.hoisted(() => vi.fn());
const triggerCurrentSyncMutateAsync = vi.hoisted(() => vi.fn());
const triggerPrizeSyncMutateAsync = vi.hoisted(() => vi.fn());
const triggerJackpotSyncMutateAsync = vi.hoisted(() => vi.fn());
const triggerHighestWinsSyncMutateAsync = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawSyncJobs: (...args: unknown[]) => mockUseDrawSyncJobs(...args),
  useTriggerSync: () => mockUseTriggerSync(),
  useTriggerCurrentSync: () => mockUseTriggerCurrentSync(),
  useTriggerPrizeSync: () => mockUseTriggerPrizeSync(),
  useTriggerJackpotSync: () => mockUseTriggerJackpotSync(),
  useTriggerHighestWinsSync: () => mockUseTriggerHighestWinsSync(),
  useCheckGaps: () => mockUseCheckGaps(),
}));

import DrawsSyncPage from "@/pages/draws/DrawsSyncPage";

describe("DrawsSyncPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [{ id: "game-1", name: "Gra testowa" }],
    });
    mockUseDrawSyncJobs.mockReturnValue({
      data: [],
      isLoading: false,
      refetch: vi.fn(),
    });
    mockUseTriggerSync.mockReturnValue({ isPending: false, mutateAsync: triggerSyncMutateAsync });
    mockUseTriggerCurrentSync.mockReturnValue({ isPending: false, mutateAsync: triggerCurrentSyncMutateAsync });
    mockUseTriggerPrizeSync.mockReturnValue({ isPending: false, mutateAsync: triggerPrizeSyncMutateAsync });
    mockUseTriggerJackpotSync.mockReturnValue({ isPending: false, mutateAsync: triggerJackpotSyncMutateAsync });
    mockUseTriggerHighestWinsSync.mockReturnValue({
      isPending: false,
      mutateAsync: triggerHighestWinsSyncMutateAsync,
    });
    mockUseCheckGaps.mockReturnValue({
      isPending: false,
      mutateAsync: vi.fn(async () => ({ games: [] })),
    });
  });

  it("wysyła dni kalendarzowe i zgłasza częściową synchronizację", async () => {
    const partial = { status: "completed_with_errors", totals: { failed: 1 }, results: [] };
    triggerCurrentSyncMutateAsync.mockResolvedValueOnce(partial);
    triggerPrizeSyncMutateAsync.mockResolvedValueOnce(partial);
    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );
    for (const label of ["Data od", "Data do"])
      fireEvent.change(screen.getByLabelText(label), { target: { value: "2026-03-29" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Synchronizuj hist/ }));
    });
    expect(triggerCurrentSyncMutateAsync).toHaveBeenCalledWith({ date_from: "2026-03-29", date_to: "2026-03-29" });
    expect(screen.getByText(/histori.*z błędami/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    fireEvent.click(screen.getByRole("button", { name: /Synchronizuj wygrane/i }));
    expect(await screen.findByText(/Błąd synchronizacji wygranych/)).toBeVisible();
  });
  it("pokazuje błąd transportu zamiast wyniku synchronizacji", async () => {
    triggerSyncMutateAsync.mockRejectedValueOnce(new Error("network"));
    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    fireEvent.click(screen.getByRole("button", { name: /Synchronizuj wyniki/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Błąd synchronizacji wyników/);
  });
  it("distinguishes missing slots from days and unassessed games", () => {
    mockUseCheckGaps.mockReturnValue({
      data: {
        games: [
          {
            game_id: "1",
            game_name: "Gra A",
            gap_days: 1,
            missing_draws: 2,
            last_missing: "2026-03-29 22:00",
            is_interval: true,
          },
          { game_id: "2", game_name: "Gra B", gap_days: null, missing_draws: null, first_date: null },
        ],
      },
    });
    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Brakujące terminy: 2/)).toBeInTheDocument();
    expect(screen.getByText(/Dni z brakami: 1/)).toBeInTheDocument();
    expect(screen.getByText(/W grach szybkich/)).toBeInTheDocument();
    expect(screen.getByText(/2026-03-29 22:00/)).toBeInTheDocument();
    expect(screen.getByText(/Brak wyników do analizy/)).toBeInTheDocument();
    expect(screen.queryByText(/kompletne dane/)).not.toBeInTheDocument();
  });

  it("renders separate buttons for wyniki, wygrane, kumulacje and największe wygrane", () => {
    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    expect(screen.getByRole("button", { name: /Synchronizuj wyniki/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Synchronizuj wygrane/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Synchronizuj kumulacje/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Synchronizuj największe wygrane/i })).toBeInTheDocument();
  });

  it("calls dedicated dataset sync hooks for the selected game", async () => {
    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Synchronizuj wygrane/i }));
      fireEvent.click(screen.getByRole("button", { name: /Synchronizuj kumulacje/i }));
      fireEvent.click(screen.getByRole("button", { name: /Synchronizuj największe wygrane/i }));
    });

    expect(triggerPrizeSyncMutateAsync).toHaveBeenCalledWith({ game_id: "game-1" });
    expect(triggerJackpotSyncMutateAsync).toHaveBeenCalledWith({ game_id: "game-1" });
    expect(triggerHighestWinsSyncMutateAsync).toHaveBeenCalledWith({ game_id: "game-1" });
  });

  it("renders totals from dataset sync responses", async () => {
    triggerJackpotSyncMutateAsync.mockResolvedValue({
      status: "completed",
      totals: { games_processed: 1, game_infos_upserted: 1, jackpot_snapshots_upserted: 1, failed: 0 },
    });

    render(
      <MemoryRouter>
        <DrawsSyncPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Synchronizuj kumulacje/i }));
    });

    expect(screen.getByText(/games processed:/i)).toBeInTheDocument();
    expect(screen.getByText(/jackpot snapshots upserted:/i)).toBeInTheDocument();
  });
});
