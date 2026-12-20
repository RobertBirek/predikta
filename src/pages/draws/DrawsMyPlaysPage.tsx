import { ScannedResult } from "@/components/draws/TicketScanner";
import { useState, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  useDrawGames,
  useUserJournal,
  useCreateJournalEntry,
  useDeleteJournalEntry,
  useUserTransactions,
  useCreateUserTransaction,
  useDeleteUserTransaction,
  useWalletSummary,
} from "@/features/domains/draws/hooks";
import type {
  DrawGame,
  UserDrawJournalEntry,
  JournalEntryStatus,
  UserDrawTransaction,
} from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Trash2, X, Wallet, TrendingUp, TrendingDown, BarChart3, Download } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { warsawDate, warsawMidnight } from "@/features/domains/draws/calendar";
import { journalMonths } from "@/features/domains/draws/journalMonths";
import { exportToCSV } from "@/features/domains/draws/exportCsv";

const STATUS_LABELS: Record<JournalEntryStatus, string> = {
  draft: "szkic",
  played: "zagrane",
  checked: "sprawdzone",
};

function formatCurrency(amount: number | null, currency = "PLN"): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function formatPercent(value: number) {
  return value.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("pl-PL", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export default function DrawsMyPlaysPage() {
  const [searchParams] = useSearchParams();
  const prefillGameId = searchParams.get("game_id");
  const prefillNumbers = searchParams.get("numbers");

  const { data: games } = useDrawGames();
  const { data: wallet, isError: walletError } = useWalletSummary();
  const [offset, setOffset] = useState(0);
  const { data: transactions, isError: txError, isLoading: txLoading } = useUserTransactions(10, offset);

  const [gameId, setGameId] = useState<string | null>(prefillGameId ?? null);
  const [filterStatus, setFilterStatus] = useState<JournalEntryStatus | "">("");
  const journal = useUserJournal(gameId, filterStatus || null);
  const { data: entries, isLoading: entriesLoading } = journal;
  const [visibleCount, setVisibleCount] = useState(25);
  const today = warsawDate(new Date());
  const [playDate, setPlayDate] = useState(today);
  const [entryGame, setEntryGame] = useState(prefillGameId);
  const createEntry = useCreateJournalEntry();
  const deleteEntry = useDeleteJournalEntry();
  const createTransaction = useCreateUserTransaction();
  const deleteTransaction = useDeleteUserTransaction();
  const [showForm, setShowForm] = useState(!!prefillNumbers);
  const [showDeposit, setShowDeposit] = useState(false);
  const formTrigger = useRef<HTMLButtonElement>(null);
  const transactionTrigger = useRef<HTMLButtonElement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [numbers, setNumbers] = useState(prefillNumbers ?? "");
  const [special, setSpecial] = useState(searchParams.get("special") ?? "");
  const ticketId = searchParams.get("ticket");
  const linked =
    entryGame === prefillGameId &&
    numbers === prefillNumbers &&
    special === (searchParams.get("special") ?? "") &&
    ticketId &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ticketId)
      ? ticketId
      : undefined;
  const [cost, setCost] = useState("");
  const [winAmount, setWinAmount] = useState("");
  const [status, setStatus] = useState<JournalEntryStatus>("draft");
  const [notes, setNotes] = useState("");

  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState<"deposit" | "withdrawal">("deposit");
  const [txTitle, setTxTitle] = useState("");

  const { months: monthlyData, undated } = useMemo(() => journalMonths(entries ?? [], today), [entries, today]);
  const gameNames = new Map(games?.map((game) => [game.id, game.name]));

  const handleCreateEntry = async () => {
    if (!entryGame || !title.trim() || !numbers.trim() || !playDate || createEntry.isPending) return;
    const ticket = journalSelection(
      games?.find((g) => g.id === entryGame),
      numbers,
      special,
      cost,
      winAmount,
    );
    if (!ticket) {
      toast.error("Sprawdź zakres i liczbę typów, liczby dodatkowe i kwoty.");
      return;
    }
    try {
      await createEntry.mutateAsync({
        ...ticket,
        title: title.trim(),
        ticket_id: linked,
        play_date: warsawMidnight(new Date(playDate)),
        cost: cost ? Number(cost) : undefined,
        win_amount: winAmount ? Number(winAmount) : undefined,
        status,
        notes: notes.trim() || undefined,
      });
    } catch {
      toast.error("Nie udało się zapisać gry. Sprawdź dane i spróbuj ponownie.");
      return;
    }
    if (gameId && gameId !== entryGame) setGameId(entryGame);
    if (filterStatus && filterStatus !== status) setFilterStatus("");
    setVisibleCount(25);
    toast.success("Dodano grę");
    resetForm();
  };

  const closeTransaction = () => {
    setShowDeposit(false);
    transactionTrigger.current?.focus();
  };

  const handleCreateTransaction = async () => {
    const amount = Number(txAmount);
    if (!validAmount(amount) || amount <= 0) {
      toast.error("Podaj poprawną kwotę");
      return;
    }
    try {
      await createTransaction.mutateAsync({
        amount,
        category: txCategory,
        title: txTitle.trim() || undefined,
      });
    } catch {
      toast.error("Nie udało się zapisać transakcji.");
      return;
    }
    setOffset(0);
    toast.success(txCategory === "deposit" ? "Dodano wpłatę" : "Dodano wypłatę");
    setTxAmount("");
    setTxTitle("");
    closeTransaction();
  };

  const resetForm = () => {
    formTrigger.current?.focus();
    setShowForm(false);
    setTitle("");
    setPlayDate(today);
    setNumbers("");
    setSpecial("");
    setCost("");
    setWinAmount("");
    setStatus("draft");
    setNotes("");
  };

  const recentTransactions = transactions?.rows ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title="Moje gry" description="Prywatny dziennik gier. Saldo obejmuje wszystkie gry bez szkiców." />

      {/* Wallet summary */}
      {walletError && <p role="alert">Nie udało się pobrać salda.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8 [overflow-wrap:anywhere]">
        <div className="rounded-xl border bg-card p-4 col-span-2">
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground mb-1">
            <Wallet className="h-3.5 w-3.5" />
            Saldo
          </div>
          <div
            className={`text-2xl font-semibold ${(wallet?.balance ?? 0) >= 0 ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}
          >
            {formatCurrency(wallet?.balance ?? null)}
          </div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Wpłaty</div>
          <div className="mt-2 text-lg font-semibold">{formatCurrency(wallet?.totalDeposits ?? null)}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Wypłaty</div>
          <div className="mt-2 text-lg font-semibold">{formatCurrency(wallet?.totalWithdrawals ?? null)}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Koszt gry</div>
          <div className="mt-2 text-lg font-semibold">{formatCurrency(wallet?.totalCosts ?? null)}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Wygrane</div>
          <div className="mt-2 text-lg font-semibold">{formatCurrency(wallet?.totalWinnings ?? null)}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">ROI</div>
          <div
            className={`mt-2 text-lg font-semibold ${(wallet?.roi ?? 0) >= 0 ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}
          >
            {wallet?.roi != null ? formatPercent(wallet.roi) : "—"}
          </div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Trafienia</div>
          <div className="mt-2 text-lg font-semibold">
            {wallet?.wonCount ?? 0}/{wallet?.playedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Monthly chart */}
      {!journal.isError && !entriesLoading && (
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-medium text-sm">Miesięczny przegląd</h3>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            {gameNames.get(gameId ?? "") ?? "Wszystkie gry"} ·{" "}
            {filterStatus ? STATUS_LABELS[filterStatus] : "zagrane i sprawdzone"} · ostatnie 6 miesięcy
          </p>
          {undated > 0 && <p className="mb-3 text-sm">Wpisy bez daty poza wykresem i tabelą ({undated}).</p>}
          {monthlyData.some((month) => month.count) ? (
            <>
              <div className="mb-2 flex flex-wrap gap-4 text-xs" aria-hidden="true">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-primary" />
                  Koszty (zł)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-green-500" />
                  Wygrane (zł)
                </span>
              </div>
              <div className="h-48" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                    <XAxis
                      dataKey="label"
                      tickFormatter={(value: string) => value.split(" ")[0]}
                      interval={0}
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={36} />
                    <Tooltip
                      contentStyle={{ borderRadius: 8, fontSize: 12, background: "hsl(var(--card))" }}
                      itemStyle={{ color: "hsl(var(--card-foreground))" }}
                      formatter={(value: number) => formatCurrency(value)}
                    />
                    <Bar
                      dataKey="koszty"
                      fill="hsl(var(--primary))"
                      radius={[2, 2, 0, 0]}
                      maxBarSize={24}
                      name="Koszty"
                    />
                    <Bar dataKey="wygrane" fill="#22c55e" radius={[2, 2, 0, 0]} maxBarSize={24} name="Wygrane" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer py-2 font-medium text-primary">Bilans miesiąc po miesiącu</summary>
                <div className="overflow-x-auto">
                  <table className="w-full text-right tabular-nums">
                    <caption className="sr-only">Koszty, wygrane i bilans gier według miesiąca w złotych</caption>
                    <thead>
                      <tr>
                        <th className="text-left">Miesiąc</th>
                        <th>Koszty</th>
                        <th>Wygrane</th>
                        <th>Bilans</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyData.map((m) => (
                        <tr key={m.key} className="border-t">
                          <th scope="row" className="py-2 text-left font-medium">
                            {m.label}
                          </th>
                          <td>{formatCurrency(m.koszty)}</td>
                          <td>{formatCurrency(m.wygrane)}</td>
                          <td>{formatCurrency(m.bilans)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <p className="text-sm">
              {filterStatus === "draft"
                ? "Szkice nie wpływają na bilans."
                : "W tym okresie nie ma zagranych ani sprawdzonych gier z datą."}
            </p>
          )}
        </div>
      )}

      {/* Wallet actions */}
      <div className="flex gap-2 flex-wrap">
        <button
          aria-expanded={showDeposit && txCategory === "deposit"}
          onClick={(event) => {
            transactionTrigger.current = event.currentTarget;
            setTxCategory("deposit");
            setShowDeposit(true);
          }}
          className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
        >
          <TrendingUp className="h-4 w-4" />
          Wpłata
        </button>
        <button
          aria-expanded={showDeposit && txCategory === "withdrawal"}
          onClick={(event) => {
            transactionTrigger.current = event.currentTarget;
            setTxCategory("withdrawal");
            setShowDeposit(true);
          }}
          className="px-4 py-2 rounded border text-sm flex items-center gap-2 hover:bg-muted"
        >
          <TrendingDown className="h-4 w-4" />
          Wypłata
        </button>
        <button
          onClick={() => {
            if (!entries?.length) {
              toast.error("Brak danych do eksportu");
              return;
            }
            const rows = entries.map((e) => [
              e.play_date ? warsawDate(new Date(e.play_date)) : "",
              gameNames.get(e.game_id) ?? "",
              e.title,
              e.main_numbers.join(" "),
              e.special_numbers?.join(" ") ?? "",
              e.cost?.toFixed(2) ?? "",
              e.win_amount?.toFixed(2) ?? "",
              e.status,
            ]);
            exportToCSV(
              `moje-gry-${today}.csv`,
              ["Data", "Gra", "Tytuł", "Liczby", "Dodatkowe", "Koszt", "Wygrana", "Status"],
              rows,
            );
            toast.success("Dane wyeksportowane");
          }}
          className="px-4 py-2 rounded border text-sm flex items-center gap-2 hover:bg-muted"
        >
          <Download className="h-4 w-4" />
          Eksport CSV
        </button>
      </div>

      {/* Deposit/Withdrawal form */}
      {showDeposit && (
        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">{txCategory === "deposit" ? "Nowa wpłata" : "Nowa wypłata"}</h3>
            <button
              aria-label="Zamknij formularz transakcji"
              onClick={closeTransaction}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="tx-amount" className="text-xs text-muted-foreground block mb-1">
                Kwota (zł)
              </label>
              <input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded border px-3 py-2 text-sm bg-background"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tx-title" className="text-xs text-muted-foreground block mb-1">
                Opis (opcjonalnie)
              </label>
              <input
                id="tx-title"
                value={txTitle}
                onChange={(e) => setTxTitle(e.target.value)}
                placeholder="np. Wpłata na konto"
                className="w-full rounded border px-3 py-2 text-sm bg-background"
              />
            </div>
          </div>
          <button
            onClick={handleCreateTransaction}
            disabled={createTransaction.isPending || !txAmount || Number(txAmount) <= 0}
            className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
          >
            {createTransaction.isPending ? "Zapisywanie..." : "Zapisz"}
          </button>
        </div>
      )}

      {/* Journal entries */}
      <div className="rounded-xl border">
        <div className="p-4 border-b flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-medium text-sm">Historia gier ({entries?.length ?? 0})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtruj według gry"
              value={gameId ?? ""}
              className="rounded border px-2 py-1 text-xs bg-background w-32"
              onChange={(e) => {
                setVisibleCount(25);
                setGameId(e.target.value || null);
              }}
            >
              <option value="">Wszystkie gry</option>
              {games?.map((g: DrawGame) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtruj według statusu"
              value={filterStatus}
              onChange={(e) => {
                setVisibleCount(25);
                setFilterStatus(e.target.value as JournalEntryStatus | "");
              }}
              className="px-2 py-1 rounded border text-xs bg-background"
            >
              <option value="">Wszystkie</option>
              <option value="draft">Szkice</option>
              <option value="played">Zagrane</option>
              <option value="checked">Sprawdzone</option>
            </select>
            <button
              ref={formTrigger}
              aria-expanded={showForm}
              onClick={() => {
                if (showForm) return resetForm();
                setEntryGame(gameId);
                setPlayDate(today);
                setShowForm(true);
              }}
              className="px-3 py-1 rounded border text-sm flex items-center gap-1 hover:bg-muted"
            >
              <Plus className="h-3 w-3" /> Dodaj grę
            </button>
          </div>
        </div>

        {/* Add entry form */}
        {showForm && (
          <form
            className="p-4 border-b space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreateEntry();
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-medium text-sm">Nowa gra</h3>
              <button
                type="button"
                aria-label="Zamknij formularz gry"
                onClick={resetForm}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="play-game" className="text-xs text-muted-foreground block mb-1">
                  Gra
                </label>
                <select
                  id="play-game"
                  required
                  value={entryGame ?? ""}
                  onChange={(e) => setEntryGame(e.target.value || null)}
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                >
                  <option value="">Wybierz grę</option>
                  {games?.map((g: DrawGame) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="play-title" className="text-xs text-muted-foreground block mb-1">
                  Tytuł *
                </label>
                <input
                  id="play-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="np. Zestaw na środę"
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                />
              </div>
              <div>
                <label htmlFor="play-numbers" className="text-xs text-muted-foreground block mb-1">
                  Liczby *
                </label>
                <input
                  id="play-numbers"
                  required
                  value={numbers}
                  onChange={(e) => setNumbers(e.target.value)}
                  placeholder="1,5,12,23,34,45"
                  className="w-full rounded border px-3 py-2 text-sm font-mono bg-background"
                />
              </div>
              <label className="text-xs text-muted-foreground">
                Dodatkowe liczby
                <input
                  value={special}
                  onChange={(e) => setSpecial(e.target.value)}
                  placeholder="np. 2,8"
                  className="mt-1 w-full rounded border px-3 py-2 text-sm font-mono bg-background text-foreground"
                />
              </label>
              <div>
                <label htmlFor="play-cost" className="text-xs text-muted-foreground block mb-1">
                  Koszt (zł)
                </label>
                <input
                  id="play-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                />
              </div>
              <div>
                <label htmlFor="play-win" className="text-xs text-muted-foreground block mb-1">
                  Wygrana (zł)
                </label>
                <input
                  id="play-win"
                  type="number"
                  step="0.01"
                  min="0"
                  value={winAmount}
                  onChange={(e) => setWinAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                />
              </div>
              <div>
                <label htmlFor="play-status" className="text-xs text-muted-foreground block mb-1">
                  Status
                </label>
                <select
                  id="play-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as JournalEntryStatus)}
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                >
                  <option value="draft">Szkic</option>
                  <option value="played">Zagrane</option>
                  <option value="checked">Sprawdzone</option>
                </select>
              </div>
              <div>
                <label htmlFor="play-date" className="text-xs text-muted-foreground block mb-1">
                  Data gry
                </label>
                <input
                  id="play-date"
                  required
                  type="date"
                  value={playDate}
                  onChange={(e) => setPlayDate(e.target.value)}
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                />
              </div>
              <div>
                <label htmlFor="play-notes" className="text-xs text-muted-foreground block mb-1">
                  Notatka
                </label>
                <input
                  id="play-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Opcjonalna notatka"
                  className="w-full rounded border px-3 py-2 text-sm bg-background"
                />
              </div>
            </div>
            {linked && (
              <p className="text-sm">
                Wpis połączony z kuponem #{linked.slice(0, 8)}. Zmiana gry lub liczb odłączy kupon.
              </p>
            )}
            <button
              type="submit"
              disabled={createEntry.isPending || !entryGame || !playDate || !title.trim() || !numbers.trim()}
              className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
            >
              {createEntry.isPending ? "Zapisywanie..." : "Zapisz grę"}
            </button>
          </form>
        )}

        {/* Entry list */}
        <div className="p-4">
          {journal.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3">
              Nie udało się pobrać historii gier.
              <button onClick={() => void journal.refetch()} className="min-h-10 text-primary underline">
                Spróbuj ponownie
              </button>
            </div>
          ) : entriesLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="rounded-lg border p-3 space-y-2">
                  <Skeleton className="h-5 w-1/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              ))}
            </div>
          ) : !entries?.length ? (
            <EmptyState
              title="Brak gier"
              description={'Dodaj pierwszą grę klikając "Dodaj grę".'}
              icon={<BarChart3 className="h-8 w-8" />}
            />
          ) : (
            <div className="space-y-2">
              {entries.slice(0, visibleCount).map((e: UserDrawJournalEntry) => (
                <div key={e.id} className="rounded-lg border p-3 flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{e.title}</span>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded ${
                          e.status === "draft"
                            ? "bg-muted text-muted-foreground"
                            : e.status === "played"
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200"
                              : "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200"
                        }`}
                      >
                        {STATUS_LABELS[e.status] || e.status}
                      </span>
                    </div>
                    <p className="text-sm font-medium">{gameNames.get(e.game_id) ?? "Nieznana gra"}</p>
                    <div className="text-sm text-muted-foreground font-mono break-words">
                      {e.main_numbers?.join(", ")}
                      {e.special_numbers?.length ? (
                        <span className="text-amber-800 dark:text-amber-200"> | {e.special_numbers.join(", ")}</span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-muted-foreground">
                      {e.play_date &&
                        e.tags
                          ?.filter((t) => /^scan:(day|[a-f0-9-]{36})$/i.test(t))
                          .slice(0, 1)
                          .map((t) => {
                            const game = games?.find((g) => g.id === e.game_id);
                            return game ? <ScannedResult key={t} entry={e} game={game} refId={t.slice(5)} /> : null;
                          })}
                      {e.tags
                        ?.filter((t) => typeof t === "string" && /^ticket:[a-f0-9-]{36}$/i.test(t))
                        .map((tag) => (
                          <span key={tag}>Kupon #{tag.slice(7, 15)}</span>
                        ))}
                      <span>{e.play_date ? formatDate(e.play_date) : "Brak daty"}</span>
                      {e.cost != null && e.cost > 0 && <span>Koszt: {formatCurrency(e.cost)}</span>}
                      {e.win_amount != null && e.win_amount > 0 && (
                        <span className="text-green-700 dark:text-green-300 font-medium">
                          Wygrana: {formatCurrency(e.win_amount)}
                        </span>
                      )}
                      {e.cost != null && e.cost > 0 && e.win_amount != null && (
                        <span
                          className={
                            e.win_amount >= e.cost
                              ? "text-green-700 dark:text-green-300"
                              : "text-red-700 dark:text-red-300"
                          }
                        >
                          {formatPercent(((e.win_amount - e.cost) / e.cost) * 100)} ROI
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    aria-label={`Usuń grę: ${e.title}`}
                    onClick={() => setDeleteTarget(e.id)}
                    className="ml-2 grid size-10 shrink-0 place-items-center text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {entries.length > visibleCount && (
                <button
                  className="min-h-10 px-3 text-sm text-primary underline"
                  onClick={() => setVisibleCount(visibleCount + 25)}
                >
                  Pokaż kolejne wpisy
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Transaction history */}
      {txError && <p role="alert">Nie udało się pobrać historii transakcji.</p>}
      {txLoading && <p role="status">Ładowanie transakcji…</p>}
      {(recentTransactions.length > 0 || offset > 0) && (
        <div className="rounded-xl border">
          <div className="p-4 border-b">
            <h3 className="font-medium text-sm">Historia wpłat i wypłat ({transactions?.total ?? "…"})</h3>
            <nav aria-label="Strony historii transakcji" className="flex items-center gap-3 text-sm">
              <button
                type="button"
                className="min-h-10 disabled:opacity-50"
                disabled={!offset || txLoading}
                onClick={() => setOffset(offset - 10)}
              >
                Poprzednia
              </button>
              <span aria-live="polite">Strona {offset / 10 + 1}</span>
              <button
                type="button"
                className="min-h-10 disabled:opacity-50"
                disabled={offset + 10 >= (transactions?.total ?? 0) || txLoading}
                onClick={() => setOffset(offset + 10)}
              >
                Następna
              </button>
            </nav>
          </div>
          <div className="p-4 space-y-2">
            {recentTransactions.map((t: UserDrawTransaction) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <div className="flex items-center gap-2">
                  {t.category === "deposit" ? (
                    <TrendingUp className="h-4 w-4 text-green-500" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-red-500" />
                  )}
                  <div>
                    <span className="font-medium">{t.title || (t.category === "deposit" ? "Wpłata" : "Wypłata")}</span>
                    <span className="text-xs text-muted-foreground ml-2">{formatDate(t.created_at)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono ${t.category === "deposit" ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}
                  >
                    {t.category === "deposit" ? "+" : "-"}
                    {formatCurrency(t.amount)}
                  </span>
                  <button
                    aria-label={`Usuń transakcję: ${t.title || (t.category === "deposit" ? "Wpłata" : "Wypłata")}, ${formatCurrency(t.amount)}, ${formatDate(t.created_at)}`}
                    onClick={() => setDeleteTxTarget(t.id)}
                    className="grid size-10 place-items-center text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        manualClose
        loading={deleteEntry.isPending}
        error={deleteError}
        onOpenChange={(open) => {
          if (!open && !deleteEntry.isPending) {
            setDeleteError(null);
            setDeleteTarget(null);
          }
        }}
        title="Usuń grę"
        description="Czy na pewno chcesz usunąć tę grę z historii? Tej operacji nie można cofnąć."
        confirmLabel="Usuń"
        confirmVariant="destructive"
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleteError(null);
          try {
            await deleteEntry.mutateAsync(deleteTarget);
          } catch {
            setDeleteError("Nie udało się usunąć gry. Spróbuj ponownie.");
            return;
          }
          toast.success("Gra usunięta");
          setDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={!!deleteTxTarget}
        manualClose
        loading={deleteTransaction.isPending}
        error={deleteError}
        onOpenChange={(open) => {
          if (!open && !deleteTransaction.isPending) {
            setDeleteError(null);
            setDeleteTxTarget(null);
          }
        }}
        title="Usuń transakcję"
        description="Czy na pewno chcesz usunąć tę transakcję?"
        confirmLabel="Usuń"
        confirmVariant="destructive"
        onConfirm={async () => {
          if (!deleteTxTarget) return;
          setDeleteError(null);
          try {
            await deleteTransaction.mutateAsync(deleteTxTarget);
          } catch {
            setDeleteError("Nie udało się usunąć transakcji. Spróbuj ponownie.");
            return;
          }
          toast.success("Transakcja usunięta");
          setDeleteTxTarget(null);
        }}
      />
    </div>
  );
}
import { journalSelection, validAmount } from "@/features/domains/draws/selection";
