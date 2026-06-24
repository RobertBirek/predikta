import { useState } from "react";
import { useDrawGames, useDrawSyncJobs } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { RefreshCw } from "lucide-react";

export default function DrawsSyncPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const { data: jobs, isLoading } = useDrawSyncJobs(gameId);

  return (
    <div className="space-y-4">
      <PageHeader title="Synchronizacja" description="Synchronizuj dane z zewnętrznymi źródłami." />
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
        <EmptyState title="Wybierz grę" description="Wybierz grę aby zobaczyć historię synchronizacji." />
      ) : isLoading ? (
        <LoadingState title="Synchronizacja" />
      ) : !jobs?.length ? (
        <EmptyState
          title="Brak jobów"
          description="Nie znaleziono jobów synchronizacji. Funkcja sync będzie dostępna po wdrożeniu backend job engine."
        />
      ) : (
        <div className="space-y-2">
          {jobs.map((j: any) => (
            <div key={j.id} className="rounded-lg border p-3 flex items-center justify-between">
              <div>
                <div className="font-medium capitalize">{j.job_type?.replace(/_/g, " ")}</div>
                <div className="text-sm text-muted-foreground">
                  {new Date(j.created_at).toLocaleDateString("pl-PL")}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs px-2 py-0.5 rounded ${j.status === "completed" ? "bg-green-100 text-green-700" : j.status === "failed" ? "bg-red-100 text-red-700" : "bg-muted"}`}
                >
                  {j.status}
                </span>
                {j.records_created > 0 && <span className="text-xs text-muted-foreground">+{j.records_created}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-xl border p-8 text-center">
        <RefreshCw className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
        <EmptyState
          title="Sync engine"
          description="Silnik synchronizacji z zewnętrznymi API będzie dostępny po wdrożeniu backend job engine."
        />
      </div>
    </div>
  );
}
