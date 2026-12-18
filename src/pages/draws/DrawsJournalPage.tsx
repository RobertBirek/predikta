import { warsawDate } from "@/features/domains/draws/calendar";
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  useDrawGames,
  useUserJournal,
  useCreateJournalEntry,
  useDeleteJournalEntry,
} from "@/features/domains/draws/hooks";
import type { DrawGame, UserDrawJournalEntry, JournalEntryStatus } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Trash2, X, BookOpen } from "lucide-react";

const STATUS_LABELS: Record<JournalEntryStatus, string> = {
  draft: "szkic",
  played: "zagrane",
  checked: "sprawdzone",
};

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("pl-PL");
}

export default function DrawsJournalPage() {
  const [searchParams] = useSearchParams();
  const prefillGameId = searchParams.get("game_id");
  const prefillNumbers = searchParams.get("numbers");

  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(prefillGameId ?? null);
  const [filterStatus, setFilterStatus] = useState<JournalEntryStatus | "">("");
  const { data: entries, isLoading } = useUserJournal(gameId, filterStatus || null);
  const createEntry = useCreateJournalEntry();
  const deleteEntry = useDeleteJournalEntry();
  const [showForm, setShowForm] = useState(!!prefillNumbers);
  const formTrigger = useRef<HTMLButtonElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [numbers, setNumbers] = useState(prefillNumbers ?? "");
  const [special, setSpecial] = useState(searchParams.get("special") ?? "");
  const [day, setDay] = useState(warsawDate(new Date()));
  const ticketId = searchParams.get("ticket");
  const linked =
    gameId === prefillGameId &&
    numbers === prefillNumbers &&
    special === (searchParams.get("special") ?? "") &&
    ticketId &&
    /^[a-f0-9-]{36}$/i.test(ticketId)
      ? ticketId
      : undefined;
  const [cost, setCost] = useState("");
  const [winAmount, setWinAmount] = useState("");
  const [status, setStatus] = useState<JournalEntryStatus>("draft");
  const [notes, setNotes] = useState("");

  const handleCreate = async () => {
    if (!gameId || !title.trim() || !numbers.trim()) return;
    const mainNumbers = numbers
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => !isNaN(n));
    if (mainNumbers.length === 0) return;

    const extra = special.trim() ? special.split(",").map((n) => Number(n.trim())) : [];
    if (
      !day ||
      [...mainNumbers, ...extra].some((n) => !Number.isSafeInteger(n) || n < 1) ||
      mainNumbers.length !== numbers.split(",").length ||
      [cost, winAmount].some((s) => s && (!Number.isFinite(Number(s)) || Number(s) < 0))
    ) {
      toast.error("Sprawdź datę, liczby i kwoty wpisu.");
      return;
    }
    try {
      await createEntry.mutateAsync({
        special_numbers: extra,
        ticket_id: linked,
        play_date: day + "T12:00:00Z",
        game_id: gameId,
        title: title.trim(),
        main_numbers: mainNumbers,
        cost: cost ? Number(cost) : undefined,
        win_amount: winAmount ? Number(winAmount) : undefined,
        status,
        notes: notes.trim() || undefined,
      });
    } catch {
      toast.error("Nie udało się zapisać wpisu.");
      return;
    }
    toast.success("Wpis zapisany");
    resetForm();
  };

  const resetForm = () => {
    formTrigger.current?.focus();
    setShowForm(false);
    setTitle("");
    setNumbers("");
    setSpecial("");
    setDay(warsawDate(new Date()));
    setCost("");
    setWinAmount("");
    setStatus("draft");
    setNotes("");
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Dziennik" description="Twój prywatny dziennik zestawów, kosztów i wyników." />

      <div className="flex gap-2 flex-wrap items-center">
        {games?.map((g: DrawGame) => (
          <button
            key={g.id}
            aria-pressed={gameId === g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
        {gameId && (
          <>
            <select
              aria-label="Filtruj według statusu"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as JournalEntryStatus | "")}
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
              onClick={() => setShowForm(!showForm)}
              className="ml-auto px-3 py-1 rounded border text-sm flex items-center gap-1 hover:bg-muted"
            >
              <Plus className="h-3 w-3" /> Nowy wpis
            </button>
          </>
        )}
      </div>

      {showForm && (
        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">Nowy wpis w dzienniku</h3>
            <button
              aria-label="Zamknij formularz wpisu"
              onClick={resetForm}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="journal-title" className="text-xs text-muted-foreground block mb-1">
                Tytuł *
              </label>
              <input
                id="journal-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="np. Zestaw na środę"
                className="w-full rounded border px-3 py-2 text-sm bg-background"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="journal-numbers" className="text-xs text-muted-foreground block mb-1">
                Liczby * (np. 1,5,12,23,34,45)
              </label>
              <input
                id="journal-numbers"
                required
                value={numbers}
                onChange={(e) => setNumbers(e.target.value)}
                placeholder="1,5,12,23,34,45"
                className="w-full rounded border px-3 py-2 text-sm font-mono bg-background"
              />
            </div>
            <label className="text-xs">
              Liczby dodatkowe
              <input
                className="mt-1 w-full rounded border px-3 py-2 text-sm bg-background"
                value={special}
                onChange={(e) => setSpecial(e.target.value)}
                placeholder="np. 2,8"
              />
            </label>
            <label className="text-xs">
              Data gry
              <input
                className="mt-1 w-full rounded border px-3 py-2 text-sm bg-background"
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            {linked && (
              <p className="sm:col-span-2 text-sm">
                Wpis połączony z kuponem #{linked.slice(0, 8)}. Zmiana gry lub liczb odłączy kupon.
              </p>
            )}
            <div>
              <label htmlFor="journal-cost" className="text-xs text-muted-foreground block mb-1">
                Koszt (zł)
              </label>
              <input
                id="journal-cost"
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
              <label htmlFor="journal-win" className="text-xs text-muted-foreground block mb-1">
                Wygrana (zł)
              </label>
              <input
                id="journal-win"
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
              <label htmlFor="journal-status" className="text-xs text-muted-foreground block mb-1">
                Status
              </label>
              <select
                id="journal-status"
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
              <label htmlFor="journal-notes" className="text-xs text-muted-foreground block mb-1">
                Notatka
              </label>
              <input
                id="journal-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opcjonalna notatka"
                className="w-full rounded border px-3 py-2 text-sm bg-background"
              />
            </div>
          </div>
          <button
            onClick={handleCreate}
            disabled={createEntry.isPending || !title.trim() || !numbers.trim()}
            className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
          >
            {createEntry.isPending ? "Zapisywanie..." : "Zapisz wpis"}
          </button>
        </div>
      )}

      {!gameId ? (
        <EmptyState
          title="Wybierz grę"
          description="Wybierz grę aby zobaczyć dziennik."
          icon={<BookOpen className="h-8 w-8" />}
        />
      ) : isLoading ? (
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
          title="Pusty dziennik"
          description="Nie masz jeszcze żadnych wpisów. Dodaj pierwszy wpis powyżej."
          icon={<BookOpen className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-2">
          {entries.map((e: UserDrawJournalEntry) => (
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
                <div className="text-sm text-muted-foreground font-mono">
                  {e.main_numbers?.join(", ")}
                  {e.special_numbers?.length ? (
                    <span className="text-amber-600"> | {e.special_numbers.join(", ")}</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                  {e.tags?.find((t) => typeof t === "string" && t.startsWith("ticket:")) && (
                    <span>
                      Kupon #{e.tags.find((t) => typeof t === "string" && t.startsWith("ticket:"))?.slice(7, 15)}
                    </span>
                  )}
                  {e.play_date && <span>{formatDate(e.play_date)}</span>}
                  {e.cost != null && e.cost > 0 && <span>Koszt: {e.cost.toFixed(2)} zł</span>}
                  {e.win_amount != null && e.win_amount > 0 && (
                    <span className="text-green-600 dark:text-green-400 font-medium">
                      Wygrana: {e.win_amount.toFixed(2)} zł
                    </span>
                  )}
                </div>
              </div>
              <button
                aria-label={`Usuń wpis: ${e.title}`}
                onClick={() => setDeleteTarget(e.id)}
                className="ml-2 text-muted-foreground hover:text-red-500 flex-shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Usuń wpis"
        description="Czy na pewno chcesz usunąć ten wpis z dziennika? Tej operacji nie można cofnąć."
        confirmLabel="Usuń"
        confirmVariant="destructive"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteEntry.mutateAsync(deleteTarget);
          toast.success("Wpis usunięty");
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
