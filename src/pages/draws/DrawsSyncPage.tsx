import { useState } from "react";
import {
  useDrawGames,
  useDrawSyncJobs,
  useTriggerCurrentSync,
  useTriggerHighestWinsSync,
  useTriggerJackpotSync,
  useTriggerPrizeSync,
  useTriggerSync,
  useCheckGaps,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawSyncJob } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { RefreshCw, Clock, CheckCircle, XCircle, Loader2, Calendar, Search } from "lucide-react";

type CurrentSyncResult = {
  status: string;
  totals: { created?: number; updated?: number; skipped?: number; failed?: number };
  results: Array<{
    game_id: string;
    game_name: string;
    game_key: string;
    job_id: string | null;
    status: string;
    created: number;
    updated: number;
    skipped: number;
    error: string | null;
  }>;
  error?: string;
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  completed: <CheckCircle className="h-4 w-4 text-green-500" />,
  failed: <XCircle className="h-4 w-4 text-red-500" />,
  running: <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />,
  queued: <Clock className="h-4 w-4 text-muted-foreground" />,
};

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("pl-PL", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_CLASSES: Record<string, string> = {
  completed: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200",
  failed: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200",
  running: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200",
  queued: "bg-muted text-muted-foreground",
};

export default function DrawsSyncPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const { data: jobs, isLoading, refetch } = useDrawSyncJobs(gameId);
  const triggerSync = useTriggerSync();
  const triggerCurrentSync = useTriggerCurrentSync();
  const triggerPrizeSync = useTriggerPrizeSync();
  const triggerJackpotSync = useTriggerJackpotSync();
  const triggerHighestWinsSync = useTriggerHighestWinsSync();
  const checkGaps = useCheckGaps();
  const [syncResult, setSyncResult] = useState<{
    label: string;
    totals?: Record<string, number>;
    error?: string;
    status?: string;
  } | null>(null);
  const [currentSyncResult, setCurrentSyncResult] = useState<{
    status: string;
    totals: { created: number; updated: number; skipped: number; failed: number };
    results: Array<{
      game_id: string;
      game_name: string;
      game_key: string;
      job_id: string | null;
      status: string;
      created: number;
      updated: number;
      skipped: number;
      error: string | null;
    }>;
  } | null>(null);
  const [historyDateFrom, setHistoryDateFrom] = useState("");
  const [historyDateTo, setHistoryDateTo] = useState("");
  const [historyResult, setHistoryResult] = useState<CurrentSyncResult | null>(null);
  const [gapResult, setGapResult] = useState<Array<{
    game_name: string;
    total_draws: number;
    schedule_count: number;
    gap_days: number;
    first_date: string | null;
    last_date: string | null;
  }> | null>(null);

  const handleSync = async () => {
    if (!gameId) return;
    setSyncResult(null);
    const result = await triggerSync.mutateAsync({ game_id: gameId });
    setSyncResult({
      label: "wyników",
      status: typeof result?.status === "string" ? result.status : undefined,
      totals: {
        created: typeof result?.created === "number" ? result.created : 0,
        updated: typeof result?.updated === "number" ? result.updated : 0,
        skipped: typeof result?.skipped === "number" ? result.skipped : 0,
      },
      error: typeof result?.error === "string" ? result.error : undefined,
    });
    refetch();
  };

  const handlePrizeSync = async () => {
    if (!gameId) return;
    setSyncResult(null);
    const result = await triggerPrizeSync.mutateAsync({ game_id: gameId });
    setSyncResult({
      label: "wygranych",
      status: typeof result?.status === "string" ? result.status : undefined,
      totals:
        typeof result?.totals === "object" && result?.totals ? (result.totals as Record<string, number>) : undefined,
      error: typeof result?.error === "string" ? result.error : undefined,
    });
    refetch();
  };

  const handleJackpotSync = async () => {
    if (!gameId) return;
    setSyncResult(null);
    const result = await triggerJackpotSync.mutateAsync({ game_id: gameId });
    setSyncResult({
      label: "kumulacji",
      status: typeof result?.status === "string" ? result.status : undefined,
      totals:
        typeof result?.totals === "object" && result?.totals ? (result.totals as Record<string, number>) : undefined,
      error: typeof result?.error === "string" ? result.error : undefined,
    });
    refetch();
  };

  const handleHighestWinsSync = async () => {
    if (!gameId) return;
    setSyncResult(null);
    const result = await triggerHighestWinsSync.mutateAsync({ game_id: gameId });
    setSyncResult({
      label: "największych wygranych",
      status: typeof result?.status === "string" ? result.status : undefined,
      totals:
        typeof result?.totals === "object" && result?.totals ? (result.totals as Record<string, number>) : undefined,
      error: typeof result?.error === "string" ? result.error : undefined,
    });
    refetch();
  };

  const handleCurrentSync = async () => {
    setCurrentSyncResult(null);
    const result = await triggerCurrentSync.mutateAsync({});
    setCurrentSyncResult(result);
    refetch();
  };

  const handleHistorySync = async () => {
    if (!historyDateFrom || !historyDateTo) return;
    setHistoryResult(null);
    try {
      const result = await triggerCurrentSync.mutateAsync({
        date_from: new Date(historyDateFrom).toISOString(),
        date_to: new Date(historyDateTo + "T23:59:59").toISOString(),
      });
      setHistoryResult(result);
      refetch();
    } catch (err: unknown) {
      setHistoryResult({
        status: "failed",
        totals: {},
        results: [],
        error: err instanceof Error ? err.message : "Nieznany błąd synchronizacji.",
      });
    }
  };

  const handleCheckGaps = async () => {
    setGapResult(null);
    const result = await checkGaps.mutateAsync();
    setGapResult(result.games);
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Synchronizacja" description="Synchronizuj dane z zewnętrznymi źródłami." />

      <div className="rounded-xl border bg-card p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="text-sm font-medium">Aktualne wyniki</div>
          <p className="text-sm text-muted-foreground">
            Uruchamia synchronizację aktywnych gier za ostatnie 30 dni lub od ostatnio zapisanego wyniku.
          </p>
        </div>
        <button
          onClick={handleCurrentSync}
          disabled={triggerCurrentSync.isPending || !games?.length}
          className="px-4 py-1.5 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${triggerCurrentSync.isPending ? "animate-spin" : ""}`} />
          {triggerCurrentSync.isPending ? "Synchronizacja..." : "Synchronizuj aktualne wyniki"}
        </button>
      </div>

      {/* History sync */}
      <div className="rounded-xl border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-medium text-sm">Synchronizacja historyczna</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Pobierz wyniki dla wybranego zakresu dat dla wszystkich aktywnych gier.
        </p>
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Data od</label>
            <input
              type="date"
              value={historyDateFrom}
              onChange={(e) => setHistoryDateFrom(e.target.value)}
              className="px-3 py-1.5 rounded border text-sm bg-background"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Data do</label>
            <input
              type="date"
              value={historyDateTo}
              onChange={(e) => setHistoryDateTo(e.target.value)}
              className="px-3 py-1.5 rounded border text-sm bg-background"
            />
          </div>
          <button
            onClick={handleHistorySync}
            disabled={!historyDateFrom || !historyDateTo || triggerCurrentSync.isPending}
            className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50 mt-4"
          >
            {triggerCurrentSync.isPending ? "Synchronizacja..." : "Synchronizuj hist."}
          </button>
        </div>
        {historyResult && (
          <div className="text-sm p-3 rounded-lg border mt-2">
            <div className="font-medium mb-1">
              {historyResult.status === "failed" ? "Błąd synchronizacji" : `Synchronizacja zakończona`}
            </div>
            {historyResult.error && <div className="text-red-500">{historyResult.error}</div>}
            {historyResult.totals && (
              <div className="grid grid-cols-4 gap-2 mt-2 text-xs">
                <span>Nowe: {historyResult.totals.created ?? 0}</span>
                <span>Aktualizacje: {historyResult.totals.updated ?? 0}</span>
                <span>Pominięte: {historyResult.totals.skipped ?? 0}</span>
                <span>Błędy: {historyResult.totals.failed ?? 0}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Gap detection */}
      <div className="rounded-xl border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-medium text-sm">Analiza luk w danych</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Sprawdź, które gry mają braki w historycznych wynikach względem oczekiwanej liczby losowań.
        </p>
        <button
          onClick={handleCheckGaps}
          disabled={checkGaps.isPending}
          className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
        >
          {checkGaps.isPending ? "Sprawdzanie..." : "Sprawdź luki"}
        </button>
        {gapResult && (
          <div className="space-y-2 mt-2">
            {gapResult.filter((g) => g.gap_days > 0).length === 0 ? (
              <p className="text-sm text-green-600">Brak wykrytych luk — wszystkie gry mają kompletne dane.</p>
            ) : (
              gapResult
                .filter((g) => g.gap_days > 0)
                .map((g) => (
                  <div key={g.game_name} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <div>
                      <div className="font-medium">{g.game_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {g.first_date ?? "—"} – {g.last_date ?? "—"} • {g.total_draws} / {g.schedule_count} losowań
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-amber-600 font-mono">{g.gap_days} luk</span>
                    </div>
                  </div>
                ))
            )}
            {gapResult.filter((g) => g.gap_days === 0).length > 0 && (
              <details className="text-xs text-muted-foreground mt-2">
                <summary className="cursor-pointer hover:text-foreground">
                  Pokaż gry bez luk ({gapResult.filter((g) => g.gap_days === 0).length})
                </summary>
                <div className="space-y-1 mt-2">
                  {gapResult
                    .filter((g) => g.gap_days === 0)
                    .map((g) => (
                      <div key={g.game_name} className="flex justify-between py-1">
                        <span>{g.game_name}</span>
                        <span className="text-green-600">{g.total_draws} wyników</span>
                      </div>
                    ))}
                </div>
              </details>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="text-sm font-medium">Coverage Etapu 1</div>
        <p className="mt-1 text-sm text-muted-foreground">
          Dostępne są osobne synchronizacje dla wyników, wygranych, kumulacji i największych wygranych dla 10 gier
          liczbowych obsługiwanych przez LOTTO OpenAPI.
        </p>
      </div>

      {currentSyncResult && (
        <div
          className={`rounded-xl border p-4 ${currentSyncResult.totals.failed > 0 ? "border-amber-200 bg-amber-50 dark:bg-amber-950 dark:border-amber-800" : "border-green-200 bg-green-50 dark:bg-green-950 dark:border-green-800"}`}
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <div className="font-medium text-sm">
                {currentSyncResult.totals.failed > 0
                  ? "Synchronizacja zakończona z błędami"
                  : "Synchronizacja zakończona"}
              </div>
              <div className="text-xs text-muted-foreground">Status: {currentSyncResult.status}</div>
            </div>
            <div className="text-xs text-muted-foreground text-right">{currentSyncResult.results.length} gier</div>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-4">
            <div className="rounded-lg bg-background/70 p-2 border">
              Nowe: <span className="font-mono">{currentSyncResult.totals.created}</span>
            </div>
            <div className="rounded-lg bg-background/70 p-2 border">
              Zaktualizowane: <span className="font-mono">{currentSyncResult.totals.updated}</span>
            </div>
            <div className="rounded-lg bg-background/70 p-2 border">
              Pominięte: <span className="font-mono">{currentSyncResult.totals.skipped}</span>
            </div>
            <div className="rounded-lg bg-background/70 p-2 border">
              Błędy: <span className="font-mono">{currentSyncResult.totals.failed}</span>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {currentSyncResult.results.map((item) => (
              <div
                key={item.game_id}
                className="flex items-center justify-between gap-3 rounded-lg border bg-background/70 px-3 py-2 text-sm"
              >
                <div>
                  <div className="font-medium">{item.game_name}</div>
                  <div className="text-xs text-muted-foreground">{item.game_key}</div>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <div>{item.status}</div>
                  <div>
                    +{item.created} / {item.updated} / {item.skipped}
                  </div>
                  {item.error && <div className="text-red-500 max-w-[18rem] truncate">{item.error}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 flex-wrap items-center">
        {games?.map((g: DrawGame) => (
          <button
            key={g.id}
            onClick={() => {
              setGameId(g.id);
              setSyncResult(null);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {!gameId ? (
        <EmptyState
          title="Wybierz grę"
          description="Wybierz grę aby zobaczyć historię synchronizacji i uruchomić sync."
          icon={<RefreshCw className="h-8 w-8" />}
        />
      ) : (
        <>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
            <p className="text-sm text-amber-800 dark:text-amber-200">
              Synchronizacja działa przez backendowy adapter LOTTO OpenAPI. Operacja wymaga permissionu
              <code className="mx-1 rounded bg-amber-100 px-1 py-0.5 text-xs text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                draws.sync
              </code>
              .
            </p>
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            <button
              onClick={handleSync}
              disabled={triggerSync.isPending}
              className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${triggerSync.isPending ? "animate-spin" : ""}`} />
              {triggerSync.isPending ? "Synchronizacja..." : "Synchronizuj wyniki"}
            </button>
            <button
              onClick={handlePrizeSync}
              disabled={triggerPrizeSync.isPending}
              className="px-4 py-2 rounded border text-sm hover:bg-muted disabled:opacity-50"
            >
              {triggerPrizeSync.isPending ? "Synchronizacja..." : "Synchronizuj wygrane"}
            </button>
            <button
              onClick={handleJackpotSync}
              disabled={triggerJackpotSync.isPending}
              className="px-4 py-2 rounded border text-sm hover:bg-muted disabled:opacity-50"
            >
              {triggerJackpotSync.isPending ? "Synchronizacja..." : "Synchronizuj kumulacje"}
            </button>
            <button
              onClick={handleHighestWinsSync}
              disabled={triggerHighestWinsSync.isPending}
              className="px-4 py-2 rounded border text-sm hover:bg-muted disabled:opacity-50"
            >
              {triggerHighestWinsSync.isPending ? "Synchronizacja..." : "Synchronizuj największe wygrane"}
            </button>
          </div>

          {syncResult && (
            <div
              className={`rounded-xl border p-4 ${syncResult.error ? "border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800" : "border-green-200 bg-green-50 dark:bg-green-950 dark:border-green-800"}`}
            >
              <div className="flex items-center gap-2 mb-2">
                {syncResult.error ? (
                  <XCircle className="h-5 w-5 text-red-500" />
                ) : (
                  <CheckCircle className="h-5 w-5 text-green-500" />
                )}
                <span className="font-medium text-sm">
                  {syncResult.error
                    ? `Błąd synchronizacji ${syncResult.label}`
                    : `Synchronizacja ${syncResult.label} zakończona`}
                </span>
              </div>
              {syncResult.error ? (
                <p className="text-sm text-red-600">{syncResult.error}</p>
              ) : (
                <div className="grid gap-1 text-sm">
                  {syncResult.status && (
                    <div className="flex justify-between">
                      <span>Status:</span>
                      <span className="font-mono">{syncResult.status}</span>
                    </div>
                  )}
                  {syncResult.totals &&
                    Object.entries(syncResult.totals).map(([key, value]) => (
                      <div key={key} className="flex justify-between">
                        <span>{key.replace(/_/g, " ")}:</span>
                        <span className="font-mono">{value}</span>
                      </div>
                    ))}
                  {!syncResult.totals && !syncResult.status && (
                    <p className="text-muted-foreground">Brak nowych danych do synchronizacji.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {isLoading ? (
            <LoadingState title="Historia synchronizacji" />
          ) : !jobs?.length ? (
            <EmptyState
              title="Brak jobów sync"
              description="Kliknij jeden z przycisków synchronizacji aby uruchomić pierwszy job synchronizacji."
              icon={<RefreshCw className="h-8 w-8" />}
            />
          ) : (
            <div className="space-y-2">
              {jobs.map((j: DrawSyncJob) => (
                <div key={j.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {STATUS_ICONS[j.status] || <Clock className="h-4 w-4 text-muted-foreground" />}
                      <span className="font-medium text-sm capitalize">{j.job_type?.replace(/_/g, " ")}</span>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded ${STATUS_CLASSES[j.status] || STATUS_CLASSES.queued}`}
                      >
                        {j.status}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">{formatDate(j.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    {j.records_created > 0 && <span>+{j.records_created} nowych</span>}
                    {j.records_updated > 0 && <span>{j.records_updated} aktualiz.</span>}
                    {j.records_skipped > 0 && <span>{j.records_skipped} pominięto</span>}
                    {j.error_message && <span className="text-red-500 truncate max-w-[200px]">{j.error_message}</span>}
                    {j.started_at && !j.finished_at && (
                      <span className="flex items-center gap-1 text-blue-500">
                        <Loader2 className="h-3 w-3 animate-spin" /> w trakcie...
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
