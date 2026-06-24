import { useState } from "react";
import { useDrawGames, useDrawStatistics } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";

export default function DrawsStatisticsPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const { data: stats, isLoading } = useDrawStatistics(gameId);

  return (
    <div className="space-y-4">
      <PageHeader title="Statystyki" description="Częstotliwości, hot/cold, trendy historyczne." />
      <div className="flex gap-2 flex-wrap">
        {games?.map((g: any) => (
          <button
            key={g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>
      {!gameId ? (
        <EmptyState title="Wybierz grę" description="Wybierz grę aby zobaczyć statystyki." />
      ) : isLoading ? (
        <LoadingState title="Statystyki" />
      ) : !stats ? (
        <EmptyState title="Brak danych" description="Brak snapshotów statystycznych." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border p-4">
            <h3 className="font-medium mb-2">Hot numbers</h3>
            <div className="flex flex-wrap gap-1">
              {(stats.hot_numbers as any[])?.map((n: any, i: number) => (
                <span key={i} className="px-2 py-1 bg-red-100 text-red-700 rounded text-sm">
                  {n.number} ({n.count})
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-xl border p-4">
            <h3 className="font-medium mb-2">Cold numbers</h3>
            <div className="flex flex-wrap gap-1">
              {(stats.cold_numbers as any[])?.map((n: any, i: number) => (
                <span key={i} className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-sm">
                  {n.number} ({n.count})
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
