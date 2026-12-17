import { useDrawFilters } from "@/features/domains/draws/useDrawFilters";
import {
  useDrawGames,
  useDrawStatistics,
  useComputeStatistics,
  useDrawJackpotSnapshots,
} from "@/features/domains/draws/hooks";
import type { DrawGame, NumberFrequency } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { BarChart3, RefreshCw, TrendingUp } from "lucide-react";
import NumberHeatmap from "@/components/draws/NumberHeatmap";
import { DrawScope, GameChoice } from "@/components/draws/DrawScope";
import { useHasPermission } from "@/hooks/useHasPermission";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { format } from "date-fns";
import { pl } from "date-fns/locale";

function FrequencyBar({ items, label, colorClass }: { items: NumberFrequency[]; label: string; colorClass: string }) {
  const max = Math.max(...items.map((n) => n.count), 1);

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="font-medium mb-3">{label}</h3>
      <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2 xl:grid-cols-3 tabular-nums">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-7 text-right text-sm font-semibold">{item.number}</span>
            <div className="flex-1 h-2 rounded-full overflow-hidden bg-muted">
              <div
                className={`h-full rounded-sm transition-all ${colorClass}`}
                style={{ width: `${(item.count / max) * 100}%` }}
              />
            </div>
            <span className="w-16 text-right text-xs">{item.count.toLocaleString("pl-PL")}×</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DrawsStatisticsPage() {
  const { data: games } = useDrawGames();
  const { gameId, params, update } = useDrawFilters();
  const { data: stats, isLoading, isError, refetch } = useDrawStatistics(gameId);
  const computeStats = useComputeStatistics();
  const { allowed: canManageStatistics, loading: permissionLoading } = useHasPermission("draws.manage");
  const { data: jackpots } = useDrawJackpotSnapshots(gameId, 50);

  const game = games?.find((g: DrawGame) => g.id === gameId);

  const handleCompute = async () => {
    if (!gameId) return;
    await computeStats.mutateAsync(gameId);
    refetch();
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Statystyki" description="Porównaj częstość występowania liczb w wynikach wybranej gry." />

      <div className="flex gap-2 flex-wrap items-center">
        {games?.map((g: DrawGame) => (
          <GameChoice
            key={g.id}
            active={gameId === g.id}
            onClick={() => {
              if (gameId !== g.id) update({ game_id: g.id, compare: null });
            }}
          >
            {g.name}
          </GameChoice>
        ))}
        {gameId && canManageStatistics && !permissionLoading && (
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={handleCompute}
              disabled={computeStats.isPending}
              className="px-3 py-1 rounded border text-sm flex items-center gap-1 hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${computeStats.isPending ? "animate-spin" : ""}`} />
              Przelicz
            </button>
          </div>
        )}
      </div>

      {!gameId ? (
        <EmptyState
          title="Wybierz grę"
          description="Wybierz grę aby zobaczyć statystyki."
          icon={<BarChart3 className="h-8 w-8" />}
        />
      ) : isError ? (
        <p role="alert">
          Nie udało się pobrać statystyk.{" "}
          <button className="min-h-10 text-primary underline" onClick={() => void refetch()}>
            Spróbuj ponownie
          </button>
        </p>
      ) : isLoading ? (
        <LoadingState title="Statystyki" />
      ) : (
        <div className="space-y-4">
          {game && <DrawScope name={game.name} stats={stats} />}

          {!stats ? (
            <div className="rounded-xl border p-8 text-center space-y-4">
              <BarChart3 className="h-10 w-10 mx-auto text-muted-foreground" />
              <div>
                <p className="font-medium">Brak danych statystycznych</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Statystyki dla gry {game?.name} nie zostały jeszcze obliczone.
                </p>
              </div>
              {canManageStatistics ? (
                <button
                  onClick={handleCompute}
                  disabled={computeStats.isPending}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2 mx-auto disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${computeStats.isPending ? "animate-spin" : ""}`} />
                  {computeStats.isPending ? "Przeliczanie..." : "Przelicz statystyki"}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {game && stats.frequency_main?.length > 0 && (
                <div className="rounded-xl border p-4">
                  <NumberHeatmap
                    key={game.id}
                    selection={params.get("compare")}
                    onSelect={(numbers) => update({ compare: numbers.join(",") })}
                    total={stats.total_draws}
                    frequencies={stats.frequency_main ?? []}
                    min={game.main_numbers_min}
                    max={game.main_numbers_max}
                  />
                </div>
              )}

              {stats.frequency_main?.length > 0 && (
                <FrequencyBar
                  items={stats.frequency_main}
                  label={`Częstotliwość liczb głównych (${game?.main_numbers_min}-${game?.main_numbers_max})`}
                  colorClass="bg-primary"
                />
              )}
              {stats.frequency_special?.length > 0 && (
                <FrequencyBar
                  items={stats.frequency_special}
                  label={`Częstotliwość liczb specjalnych`}
                  colorClass="bg-primary"
                />
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border p-4">
                  <h3 className="font-medium mb-2">Najczęstsze liczby</h3>
                  <div className="flex flex-wrap gap-1">
                    {stats.hot_numbers?.length ? (
                      stats.hot_numbers.map((n: NumberFrequency, i: number) => (
                        <span
                          key={i}
                          className="px-2 py-1 bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200 rounded text-sm"
                        >
                          {n.number} ({n.count})
                        </span>
                      ))
                    ) : (
                      <span className="text-sm text-muted-foreground">Brak danych</span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border p-4">
                  <h3 className="font-medium mb-2">Najrzadsze liczby</h3>
                  <div className="flex flex-wrap gap-1">
                    {stats.cold_numbers?.length ? (
                      stats.cold_numbers.map((n: NumberFrequency, i: number) => (
                        <span
                          key={i}
                          className="px-2 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200 rounded text-sm"
                        >
                          {n.number} ({n.count})
                        </span>
                      ))
                    ) : (
                      <span className="text-sm text-muted-foreground">Brak danych</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-2">Podsumowanie</h3>
                <div className="grid gap-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Źródło</span>
                    <span>Archiwum wyników Predikty</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Wygenerowano</span>
                    <span className="font-mono">{new Date(stats.computed_at).toLocaleDateString("pl-PL")}</span>
                  </div>
                </div>
              </div>

              {jackpots && jackpots.length > 1 && (
                <div className="rounded-xl border p-4">
                  <h3 className="font-medium mb-3 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    Historia kumulacji
                  </h3>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={jackpots
                          .slice()
                          .reverse()
                          .map((j) => ({
                            date: j.snapshot_at ? format(new Date(j.snapshot_at), "dd.MM", { locale: pl }) : "",
                            value: j.jackpot_value == null ? null : j.jackpot_value / 1000000,
                          }))}
                        margin={{ top: 4, right: 4, left: -8, bottom: 0 }}
                      >
                        <XAxis dataKey="date" tick={{ fontSize: 9 }} tickLine={false} interval={3} />
                        <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} width={20} />
                        <Tooltip
                          contentStyle={{ borderRadius: 8, fontSize: 12 }}
                          formatter={(value: number) => [`${value} mln PLN`, "Kumulacja"]}
                        />
                        <Bar dataKey="value" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-xs text-muted-foreground mt-2">
                    Wartości w mln zł. Liczba pomiarów: {jackpots.length}.
                  </div>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium">Daty i dokładne kwoty</summary>
                    <dl className="mt-2 divide-y tabular-nums">
                      {jackpots.map((j) => (
                        <div key={j.id} className="flex flex-wrap justify-between gap-2 py-2">
                          <dt>{new Date(j.snapshot_at).toLocaleString("pl-PL")}</dt>
                          <dd>
                            {j.jackpot_value?.toLocaleString("pl-PL", { style: "currency", currency: "PLN" }) ??
                              "Brak danych"}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
