import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseUserJournal = vi.hoisted(() => vi.fn());
const mockUseWalletSummary = vi.hoisted(() => vi.fn());
const mockUseUserTransactions = vi.hoisted(() => vi.fn());
const mockUseCreateJournalEntry = vi.hoisted(() => vi.fn());
const mockUseCreateUserTransaction = vi.hoisted(() => vi.fn());
const mockUseDeleteJournalEntry = vi.hoisted(() => vi.fn());
const mockUseDeleteUserTransaction = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useUserJournal: (...args: unknown[]) => mockUseUserJournal(...args),
  useWalletSummary: () => mockUseWalletSummary(),
  useUserTransactions: (...args: unknown[]) => mockUseUserTransactions(...args),
  useCreateJournalEntry: () => mockUseCreateJournalEntry(),
  useCreateUserTransaction: () => mockUseCreateUserTransaction(),
  useDeleteJournalEntry: () => mockUseDeleteJournalEntry(),
  useDeleteUserTransaction: () => mockUseDeleteUserTransaction(),
}));

import DrawsMyPlaysPage from "@/pages/draws/DrawsMyPlaysPage";

describe("DrawsMyPlaysPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [{ id: "game-1", name: "Gra testowa", main_numbers_count: 6, main_numbers_max: 49 }],
    });

    mockUseUserJournal.mockReturnValue({
      data: [
        {
          id: "entry-1",
          game_id: "game-1",
          title: "Test",
          main_numbers: [1, 2, 3, 4, 5, 6],
          cost: 3,
          win_amount: 24,
          status: "played",
          play_date: "2026-06-27T20:00:00Z",
          tags: [],
          notes: null,
          created_at: "2026-06-27T20:00:00Z",
          updated_at: "2026-06-27T20:00:00Z",
        },
      ],
      isLoading: false,
    });

    mockUseWalletSummary.mockReturnValue({
      data: {
        totalDeposits: 100,
        totalWithdrawals: 0,
        totalCosts: 30,
        totalWinnings: 24,
        balance: 94,
        roi: -20,
        playedCount: 1,
        wonCount: 1,
      },
    });

    mockUseUserTransactions.mockReturnValue({ data: [], isLoading: false });
    mockUseCreateJournalEntry.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mockUseCreateUserTransaction.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mockUseDeleteJournalEntry.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mockUseDeleteUserTransaction.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  });

  it("renders wallet summary and journal entries", () => {
    render(
      <MemoryRouter>
        <DrawsMyPlaysPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Moje gry")).toBeInTheDocument();
    expect(screen.getByText("Saldo")).toBeInTheDocument();
    expect(screen.getByText("94,00 zł")).toBeInTheDocument();
    expect(screen.getByText("ROI")).toBeInTheDocument();
    expect(screen.getByText(/-20\.0%/)).toBeInTheDocument();

    expect(screen.getByText("Saldo")).toBeInTheDocument();
    expect(screen.getByText("Wpłaty")).toBeInTheDocument();
    expect(screen.getByText("Wypłaty")).toBeInTheDocument();
    expect(screen.getByText("Koszt gry")).toBeInTheDocument();
    expect(screen.getByText("Wygrane")).toBeInTheDocument();
    expect(screen.getByText("ROI")).toBeInTheDocument();
    expect(screen.getByText("Trafienia")).toBeInTheDocument();
    expect(screen.getByText("Wpłata")).toBeInTheDocument();
    expect(screen.getByText("Wypłata")).toBeInTheDocument();
    expect(screen.getByText("Eksport CSV")).toBeInTheDocument();
  });
});
