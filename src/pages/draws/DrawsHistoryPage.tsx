import { useState } from "react";
import { useDrawGames, useDrawResults } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Calendar } from "lucide-react";

export default function DrawsHistoryPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const limit = 20;
  const { data: results, isLoading } = useDrawResults(gameId, limit, page * limit);

  return (
    <div className="space-y-4">
      <PageHeader title="Historia losowań" description="Przeglądaj archiwalne wyniki losowań." />
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => {
            setGameId(null);
            setPage(0);
          }}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie
        </button>
        {games?.map((g: any) => (
          <button
            key={g.id}
            onClick={() => {
              setGameId(g.id);
              setPage(0);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>
      {isLoading ? (
        <LoadingState title="Historia" />
      ) : !results?.data?.length ? (
        <EmptyState title="Brak wyników" description="Nie znaleziono wyników dla wybranych kryteriów." />
      ) : (
        <div className="space-y-2">
          {results.data.map((r: any) => (
            <div key={r.id} className="rounded-lg border p-3 flex items-center justify-between">
              <div>
                <div className="text-sm text-muted-foreground">{new Date(r.draw_date).toLocaleDateString("pl-PL")}</div>
                <div className="font-mono">
                  {r.main_numbers?.join(", ")}
                  {r.special_numbers?.length ? ` | ${r.special_numbers.join(", ")}` : ""}
                </div>
              </div>
              <span className="text-xs text-muted-foreground">#{r.draw_system_id}</span>
            </div>
          ))}
          <div className="flex gap-2 justify-center pt-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded border text-sm disabled:opacity-50"
            >
              Poprzednia
            </button>
            <button
              disabled={!results?.data || results.data.length < limit}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded border text-sm disabled:opacity-50"
            >
              Następna
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
