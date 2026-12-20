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

import { journalMonths } from "@/features/domains/draws/journalMonths";
import DrawsMyPlaysPage from "@/pages/draws/DrawsMyPlaysPage";

describe("DrawsMyPlaysPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_count: 6,
          main_numbers_min: 1,
          main_numbers_max: 49,
          special_numbers_count: 0,
        },
      ],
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

  it.each([true, false])("wpis z kuponu zachowuje powiązanie tylko przy zgodnych liczbach (%s)", async (same) => {
    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_min: 1,
          main_numbers_max: 49,
          main_numbers_count: 6,
          special_numbers_min: 1,
          special_numbers_max: 10,
          special_numbers_count: 1,
        },
      ],
    });
    const id = "00000000-0000-4000-8000-000000000001";
    const mutateAsync = vi.fn().mockResolvedValue({});
    mockUseCreateJournalEntry.mockReturnValue({ mutateAsync });
    render(
      <MemoryRouter initialEntries={["/draws/plays?game_id=game-1&numbers=1,2,3,4,5,6&special=7&ticket=" + id]}>
        <DrawsMyPlaysPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Dodatkowe liczby")).toHaveValue("7");
    fireEvent.change(screen.getByLabelText(/^Tytuł/), { target: { value: "Wpis" } });
    if (!same) fireEvent.change(screen.getByLabelText("Dodatkowe liczby"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz grę" }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ ticket_id: same ? id : undefined, special_numbers: [same ? 7 : 8] }),
      ),
    );
  });

  it("po odmowie usunięcia zachowuje wpis i pozwala ponowić", async () => {
    const mutateAsync = vi.fn().mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(undefined);
    mockUseDeleteJournalEntry.mockReturnValue({ mutateAsync });
    render(
      <MemoryRouter>
        <DrawsMyPlaysPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Usuń grę: Test" }));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/usunąć gry/i);
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mutateAsync).toHaveBeenCalledTimes(2);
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
    expect(screen.getByText(/-20,0%/)).toBeInTheDocument();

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

  it("pokazuje wpisy wszystkich gier bez wymuszania wyboru", () => {
    render(
      <MemoryRouter>
        <DrawsMyPlaysPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Usuń grę: Test" })).toBeVisible();
    expect(screen.getByText("Gra testowa", { selector: "p" })).toBeVisible();
  });

  it("zapisuje wybrany dzień czasu polskiego oraz zerową wygraną", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    mockUseCreateJournalEntry.mockReturnValue({ mutateAsync });
    render(
      <MemoryRouter>
        <DrawsMyPlaysPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Dodaj grę" }));
    for (const [label, value] of [
      ["Gra", "game-1"],
      ["Data gry", "2026-07-01"],
      [/^Tytuł/, "Lipiec"],
      [/^Liczby/, "1,2,3,4,5,6"],
      [/^Wygrana/, "0"],
      ["Status", "checked"],
    ] as const)
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(screen.getByLabelText("Filtruj według gry")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz grę" }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          game_id: "game-1",
          play_date: "2026-06-30T22:00:00.000Z",
          win_amount: 0,
          status: "checked",
        }),
      ),
    );
  });

  it("liczy miesiące w Polsce, oddziela szkice i braki dat oraz sumuje w groszach", () => {
    const entry = { play_date: "2026-06-30T22:00:00Z", status: "played" as const, cost: 0.1, win_amount: 0 };
    const { months, undated } = journalMonths(
      [
        entry,
        { ...entry, cost: 0.2, status: "checked", win_amount: 2 },
        { ...entry, status: "draft", cost: 50 },
        { ...entry, play_date: null },
        { ...entry, play_date: "2026-06-30T21:59:59Z" },
      ],
      "2026-08-03",
    );
    expect(months).toHaveLength(6);
    expect(months[3]).toMatchObject({ key: "2026-06", count: 1, koszty: 0.1 });
    expect(months[4]).toMatchObject({ key: "2026-07", count: 2, koszty: 0.3, bilans: 1.7 });
    expect(undated).toBe(1);
    expect(journalMonths([], "2027-01-02").months[0].key).toBe("2026-08");
  });
});
