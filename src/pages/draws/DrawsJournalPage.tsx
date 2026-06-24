import { useState } from "react";
import {
  useDrawGames,
  useUserJournal,
  useCreateJournalEntry,
  useDeleteJournalEntry,
} from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Plus, Trash2 } from "lucide-react";

export default function DrawsJournalPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const { data: entries, isLoading } = useUserJournal(gameId);
  const createEntry = useCreateJournalEntry();
  const deleteEntry = useDeleteJournalEntry();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [numbers, setNumbers] = useState("");

  const handleCreate = async () => {
    if (!gameId || !title.trim() || !numbers.trim()) return;
    const mainNumbers = numbers
      .split(",")
      .map(Number)
      .filter((n) => !isNaN(n));
    await createEntry.mutateAsync({ game_id: gameId, title: title.trim(), main_numbers: mainNumbers });
    setShowForm(false);
    setTitle("");
    setNumbers("");
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Dziennik" description="Twój prywatny dziennik zestawów, kosztów i wyników." />
      <div className="flex gap-2 flex-wrap items-center">
        {games?.map((g: any) => (
          <button
            key={g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
        {gameId && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="ml-auto px-3 py-1 rounded border text-sm flex items-center gap-1"
          >
            <Plus className="h-3 w-3" /> Nowy wpis
          </button>
        )}
      </div>
      {showForm && (
        <div className="rounded-xl border p-4 space-y-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tytuł wpisu"
            className="w-full rounded border px-3 py-2 text-sm"
          />
          <input
            value={numbers}
            onChange={(e) => setNumbers(e.target.value)}
            placeholder="Liczby (np. 1,5,12,23,34,45)"
            className="w-full rounded border px-3 py-2 text-sm"
          />
          <button
            onClick={handleCreate}
            disabled={createEntry.isPending}
            className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm"
          >
            Zapisz
          </button>
        </div>
      )}
      {!gameId ? (
        <EmptyState title="Wybierz grę" description="Wybierz grę aby zobaczyć dziennik." />
      ) : isLoading ? (
        <LoadingState title="Dziennik" />
      ) : !entries?.length ? (
        <EmptyState title="Pusty dziennik" description="Nie masz jeszcze żadnych wpisów." />
      ) : (
        <div className="space-y-2">
          {entries.map((e: any) => (
            <div key={e.id} className="rounded-lg border p-3 flex items-center justify-between">
              <div>
                <div className="font-medium">{e.title}</div>
                <div className="text-sm text-muted-foreground font-mono">{e.main_numbers?.join(", ")}</div>
                {e.cost > 0 && <div className="text-xs text-muted-foreground">Koszt: {e.cost} zł</div>}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs px-2 py-0.5 rounded ${e.status === "draft" ? "bg-muted" : "bg-green-100 text-green-700"}`}
                >
                  {e.status}
                </span>
                <button onClick={() => deleteEntry.mutate(e.id)} className="text-muted-foreground hover:text-red-500">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
