import { useHasPermission } from "@/hooks/useHasPermission";
import { PlayerWatch } from "@/components/draws/PlayerWatch";
import { PersonalOverview } from "@/components/draws/PersonalOverview";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  useDrawGameInfos,
  useDrawGames,
  useDrawJackpotSnapshots,
  useDrawLatestResults,
  useDrawStatistics,
  useDrawSchedules,
  useUserFavorites,
  useDeleteFavorite,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawResult, NumberFrequency, UserDrawFavorite } from "@/features/domains/draws/types";
import { useDrawFilters } from "@/features/domains/draws/useDrawFilters";
import { formatDrawDateTime, getNextDrawDate } from "@/features/domains/draws/utils";
import JackpotMeter from "@/components/draws/JackpotMeter";
import { DrawScope, GameChoice } from "@/components/draws/DrawScope";
import { DrawsDashboardSkeleton } from "@/components/draws/DrawsDashboardSkeleton";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import {
  Calendar,
  BarChart3,
  Dices,
  TrendingUp,
  Clock,
  Hash,
  Flame,
  Star,
  Trash2,
  ArrowRight,
  Zap,
  Sparkles,
  Search,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { differenceInMilliseconds } from "date-fns";

const DAYS_PL = ["Niedz.", "Pon.", "Wt.", "Śr.", "Czw.", "Pt.", "Sob."];

function formatCurrency(amount: number | null, currency: string): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function CountdownBadge({
  schedule,
  timeZone,
  large = false,
}: {
  schedule: { day_of_week: number; draw_time: string; end_time?: string | null; interval_minutes?: number | null }[];
  timeZone: string;
  large?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  const next = getNextDrawDate(schedule, timeZone);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(intervalId);
  }, []);

  if (!next) return null;

  const diff = differenceInMilliseconds(next.date, now);
  const totalMinutes = Math.max(0, Math.floor(diff / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return (
    <span className={large ? "text-2xl font-bold tabular-nums tracking-tight" : "text-xs font-medium text-primary"}>
      {hours > 0 ? `${hours}h ` : ""}
      {minutes}min
    </span>
  );
}

function NumberBall({
  number,
  variant = "main",
  size = "sm",
}: {
  number: number;
  variant?: "main" | "special";
  size?: "sm" | "lg";
}) {
  const sizeClass = size === "lg" ? "w-10 h-10 text-sm" : "w-8 h-8 text-xs";
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-mono font-bold ${sizeClass} ${
        variant === "special" ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" : "bg-muted"
      }`}
    >
      {number}
    </span>
  );
}

export default function DrawsDashboardPage() {
  const { allowed: canInvoke } = useHasPermission("ai.runtime.invoke");

  const catalog = useDrawGames();
  const { data: games, isLoading: gamesLoading } = catalog;
  const { gameId, setGameId } = useDrawFilters();

  const selectedGame = useMemo(() => games?.find((g: DrawGame) => g.id === gameId) ?? null, [games, gameId]);
  const orderedGames = useMemo(
    () => (games ?? []).slice().sort((a: DrawGame, b: DrawGame) => a.ui_order - b.ui_order),
    [games],
  );
  const results = useDrawLatestResults(gameId, 5);
  const { data: latestResults, isLoading: resultsLoading } = results;
  const statistics = useDrawStatistics(gameId);
  const { data: stats } = statistics;
  const { data: schedules } = useDrawSchedules(gameId);
  const { data: gameInfos } = useDrawGameInfos();
  const { data: jackpots } = useDrawJackpotSnapshots(gameId, 5);
  const { data: favorites } = useUserFavorites();
  const deleteFavorite = useDeleteFavorite();

  const isLoading = gamesLoading || (gameId ? resultsLoading : false);

  const chartData = useMemo(() => {
    if (!stats?.frequency_main) return [];
    return (stats.frequency_main as NumberFrequency[]).map((item) => ({
      name: String(item.number),
      count: item.count,
    }));
  }, [stats]);

  const infoByGameId = useMemo(() => new Map((gameInfos ?? []).map((item) => [item.game_id, item])), [gameInfos]);
  const latestJackpot = jackpots?.[0] ?? null;
  const maxJackpot = useMemo(() => Math.max(...(jackpots ?? []).map((j) => j.jackpot_value ?? 0), 1), [jackpots]);
  if (gamesLoading) return <DrawsDashboardSkeleton />;
  if (catalog.isError) return <ReadError what="listy gier" retry={catalog.refetch} />;

  const handleDeleteFavorite = async (favoriteId: string) => {
    try {
      await deleteFavorite.mutateAsync(favoriteId);
      toast.success("Usunięto z ulubionych");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się usunąć z ulubionych");
    }
  };

  // ─── Stat badge mini component ──────────────────────────
  function StatBadge({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
    return (
      <div className="flex items-baseline gap-1.5">
        <span className={`text-2xl font-bold tabular-nums ${accent ? "text-amber-500" : ""}`}>{value}</span>
        <span className="text-muted-foreground">{label}</span>
      </div>
    );
  }

  // ─── Hero section (overview only) ───────────────────────────
  function OverviewHero() {
    return (
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-card via-card to-muted/30">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,hsl(var(--primary)/0.08)_0%,transparent_60%)] pointer-events-none" />
        <div className="relative p-5 md:p-8">
          <div className="flex flex-col gap-5">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold tracking-tight">Przegląd losowań</h1>
              <p className="text-muted-foreground mt-2 text-sm">
                Wybierz grę, aby zobaczyć ostatnie wyniki i rozkład liczb.
              </p>
            </div>

            <div className="flex flex-wrap gap-6 text-sm">
              <StatBadge label="w katalogu" value={String(orderedGames.length)} />
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/draws/history"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
              >
                <Search className="h-4 w-4" />
                Sprawdź wyniki
                <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
              <Link
                to="/draws/generator"
                className="inline-flex items-center gap-2 rounded-xl border bg-card px-6 py-3 text-sm font-medium hover:border-primary/50 hover:bg-muted/50 transition-all"
              >
                <Dices className="h-4 w-4" />
                Generator liczb
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Game cards grid (overview only) ────────────────────────
  function GameCardsGrid() {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {orderedGames.map((game: DrawGame) => {
          const info = infoByGameId.get(game.id);
          return (
            <button
              key={game.id}
              onClick={() => setGameId(game.id)}
              className="group relative rounded-xl border bg-card p-4 text-left hover:border-primary/50 hover:shadow-md transition-all"
            >
              <div className="mb-2">
                <div className="font-semibold text-sm">{game.name}</div>
              </div>
              <div className="text-xs text-muted-foreground mb-3">
                {game.main_numbers_count}
                {game.special_numbers_count > 0 ? `+${game.special_numbers_count}` : ""} z {game.main_numbers_max}
                {game.special_numbers_max ? ` +${game.special_numbers_max}` : ""}
              </div>
              <div className="text-xs text-muted-foreground">{info?.draws_label ?? ""}</div>
              {!game.is_active && <div className="mt-2 text-[10px] text-muted-foreground italic">Nieaktywna</div>}
            </button>
          );
        })}
      </div>
    );
  }

  // ─── Quick links row ────────────────────────────────────────
  const analysisLinks = [
    { to: "/draws/history", icon: Calendar, label: "Historia" },
    { to: "/draws/winnings", icon: TrendingUp, label: "Wygrane" },
    { to: "/draws/statistics", icon: BarChart3, label: "Statystyki" },
    { to: "/draws/plays", icon: Star, label: "Moje gry" },
  ];
  const quickLinks = [
    ...analysisLinks,
    { to: "/draws/generator", icon: Dices, label: "Generator" },
    { to: "/draws/tickets", icon: Star, label: "Moje kupony" },
    ...(canInvoke ? [{ to: "/draws/ai", icon: Sparkles, label: "AI" }] : []),
  ];

  function QuickLinks() {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {quickLinks.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="flex flex-col items-center gap-1.5 rounded-xl border bg-card p-3 hover:border-primary/50 hover:bg-muted/40 transition-all"
          >
            <link.icon className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-medium">{link.label}</span>
          </Link>
        ))}
      </div>
    );
  }

  // ─── Stat card helper ───────────────────────────────────────
  function StatCard({
    icon: Icon,
    label,
    children,
    className = "",
  }: {
    icon: React.ElementType;
    label: string;
    children: React.ReactNode;
    className?: string;
  }) {
    return (
      <div className={`rounded-xl border bg-card p-4 ${className}`}>
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
          <Icon className="h-4 w-4" />
          {label}
        </div>
        {children}
      </div>
    );
  }

  // ─── Compliance footer ──────────────────────────────────────
  function ComplianceFooter() {
    return (
      <div className="text-xs text-muted-foreground border-t pt-4 mt-8 text-center leading-relaxed">
        Predikta to narzędzie analityczne i edukacyjne. Generator liczb służy wyłącznie celom rozrywkowym. Wyniki gier
        liczbowych są losowe — żadne narzędzie statystyczne ani AI nie jest w stanie ich przewidzieć. Predikta nie
        gwarantuje wygranych.
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Game selector pills */}
      <div className="flex gap-1.5 flex-wrap">
        <GameChoice active={!gameId} onClick={() => setGameId(null)}>
          Wszystkie
        </GameChoice>
        {orderedGames.map((g: DrawGame) => (
          <GameChoice key={g.id} active={gameId === g.id} onClick={() => setGameId(g.id)}>
            {g.name}
          </GameChoice>
        ))}
      </div>

      {isLoading ? (
        <DrawsDashboardSkeleton />
      ) : !selectedGame ? (
        // ── OVERVIEW ──────────────────────────────────────────
        <>
          <OverviewHero />
          <PlayerWatch />
          <PersonalOverview />
          <GameCardsGrid />
          <QuickLinks />
          <ComplianceFooter />
        </>
      ) : (
        // ── GAME DETAIL ───────────────────────────────────────
        <>
          <DrawScope dashboard name={selectedGame.name} stats={stats} />
          <nav aria-label={`Analiza gry ${selectedGame.name}`} className="flex flex-wrap gap-2">
            {analysisLinks.map(({ to, icon: Icon, label }) => (
              <Link
                key={to}
                to={`${to}?game_id=${encodeURIComponent(selectedGame.id)}`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:border-primary focus-visible:outline-ring"
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
            {/* Total draws */}
            <StatCard icon={Hash} label="Liczba losowań">
              <div className="text-2xl font-bold tabular-nums">
                {stats?.total_draws?.toLocaleString("pl-PL") ?? "—"}
              </div>
            </StatCard>

            {/* Next draw */}
            <StatCard icon={Clock} label="Następne losowanie">
              {schedules ? (
                <CountdownBadge schedule={schedules} timeZone={selectedGame?.timezone ?? "Europe/Warsaw"} />
              ) : (
                <div className="text-lg font-bold">—</div>
              )}
              {schedules && schedules.length > 0 && (
                <div className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {schedules
                    .map(
                      (s) =>
                        `${DAYS_PL[s.day_of_week]} ${s.draw_time.slice(0, 5)}${
                          s.interval_minutes ? ` (co ${s.interval_minutes}min)` : ""
                        }`,
                    )
                    .slice(0, 4)
                    .join(", ")}
                </div>
              )}
            </StatCard>

            {/* Hot number */}
            <StatCard icon={Flame} label="Najczęstsza liczba">
              {stats?.hot_numbers?.[0] ? (
                <Link
                  to={`/draws/statistics?game_id=${encodeURIComponent(selectedGame.id)}&compare=${stats.hot_numbers[0].number}`}
                  aria-label={`Porównaj liczbę ${stats.hot_numbers[0].number}, wystąpienia ${stats.hot_numbers[0].count}`}
                  className="flex min-h-10 flex-wrap items-center gap-2 rounded-md text-sm focus-visible:outline-ring"
                >
                  <NumberBall number={stats.hot_numbers[0].number} />
                  <span className="tabular-nums">{stats.hot_numbers[0].count.toLocaleString("pl-PL")}×</span>
                  <span className="text-primary underline">Porównaj</span>
                </Link>
              ) : (
                <div className="text-lg font-bold">—</div>
              )}
            </StatCard>

            {/* Jackpot */}
            <StatCard icon={TrendingUp} label="Kumulacja" className="relative overflow-hidden">
              {latestJackpot?.jackpot_value ? (
                <>
                  <div className="text-lg font-bold tabular-nums">
                    {formatCurrency(latestJackpot.jackpot_value, "PLN")}
                  </div>
                  <JackpotMeter current={latestJackpot.jackpot_value ?? 0} max={maxJackpot} />
                </>
              ) : (
                <div className="text-lg font-bold">—</div>
              )}
            </StatCard>
          </div>

          {/* Chart + recent results */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2 rounded-xl border bg-card">
              <div className="p-4 border-b">
                <h3 className="font-medium flex items-center gap-2 text-sm">
                  <BarChart3 className="h-4 w-4" />
                  Częstotliwość liczb głównych
                </h3>
              </div>
              <div className="p-4">
                {statistics.isError ? (
                  <ReadError what="statystyk" retry={statistics.refetch} />
                ) : statistics.isLoading ? (
                  <p role="status">Ładowanie statystyk…</p>
                ) : chartData.length === 0 ? (
                  <EmptyState title="Brak danych" description="Statystyki tej gry nie są jeszcze dostępne." />
                ) : (
                  <>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} minTickGap={12} tickLine={false} />
                          <YAxis
                            tick={{ fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            width={50}
                            allowDecimals={false}
                          />
                          <Tooltip
                            contentStyle={{ borderRadius: 8, fontSize: 12 }}
                            formatter={(value: number) => [`${value} razy`, "Wystąpienia"]}
                          />
                          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={24} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <details key={selectedGame.id} className="mt-3 text-sm">
                      <summary className="cursor-pointer font-medium">Liczby i liczba wystąpień</summary>
                      <dl className="mt-3 grid grid-cols-2 gap-x-6 tabular-nums sm:grid-cols-3">
                        {chartData.map(({ name, count }) => (
                          <div key={name} className="flex justify-between border-t py-2">
                            <dt className="font-semibold">{name}</dt>
                            <dd>{count.toLocaleString("pl-PL")}×</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border">
              <div className="p-4 border-b">
                <h3 className="font-medium flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4" />
                  Ostatnie wyniki
                </h3>
              </div>
              <div className="p-4 space-y-3">
                {results.isError ? (
                  <ReadError what="wyników" retry={results.refetch} />
                ) : !latestResults?.length ? (
                  <EmptyState title="Brak danych" description="Nie ma jeszcze wyników tej gry." />
                ) : (
                  latestResults.map((r: DrawResult & { draw_games?: { name: string } }) => (
                    <div key={r.id} className="space-y-1.5 pb-3 border-b last:border-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <time className="text-muted-foreground" dateTime={r.draw_date}>
                          {formatDrawDateTime(new Date(r.draw_date))}
                        </time>
                        <Link
                          className="inline-flex min-h-8 items-center font-medium text-primary underline underline-offset-4"
                          aria-label={`Pokaż losowanie ${selectedGame.name} #${r.draw_system_id}`}
                          to={`/draws/history?game_id=${encodeURIComponent(selectedGame.id)}&draw=${r.draw_system_id}`}
                        >
                          #{r.draw_system_id}
                        </Link>
                      </div>
                      <div className="flex gap-1 flex-wrap">
                        {r.main_numbers.map((n, i) => (
                          <NumberBall key={i} number={n} />
                        ))}
                        {r.special_numbers?.length > 0 &&
                          r.special_numbers.map((n, i) => <NumberBall key={`s-${i}`} number={n} variant="special" />)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Hot / Cold */}
          {!statistics.isError && !statistics.isLoading && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-2 text-sm flex items-center gap-2">
                  <Flame className="h-3.5 w-3.5 text-red-500" />
                  Najczęstsze liczby
                </h3>
                <div className="flex flex-wrap gap-2">
                  {stats?.hot_numbers?.length ? (
                    stats.hot_numbers.map((n: NumberFrequency, i: number) => (
                      <div key={i} className="flex items-center gap-1">
                        <NumberBall number={n.number} />
                        <span className="text-xs text-muted-foreground">{n.count}x</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">Brak danych</span>
                  )}
                </div>
              </div>
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-2 text-sm flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-blue-500" />
                  Najrzadsze liczby
                </h3>
                <div className="flex flex-wrap gap-2">
                  {stats?.cold_numbers?.length ? (
                    stats.cold_numbers.map((n: NumberFrequency, i: number) => (
                      <div key={i} className="flex items-center gap-1">
                        <NumberBall number={n.number} />
                        <span className="text-xs text-muted-foreground">{n.count}x</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">Brak danych</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Favorites */}
          {favorites && favorites.length > 0 && (
            <div className="rounded-xl border">
              <div className="p-4 border-b flex items-center justify-between">
                <h3 className="font-medium flex items-center gap-2 text-sm">
                  <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                  Ulubione zestawy
                </h3>
              </div>
              <div className="p-4 space-y-2">
                {favorites
                  .filter((favorite) => !gameId || favorite.game_id === gameId)
                  .slice(0, 10)
                  .map((fav: UserDrawFavorite & { draw_games?: { name: string } }) => (
                    <div key={fav.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm">{fav.main_numbers?.join(", ")}</span>
                          {fav.special_numbers?.length > 0 && (
                            <span className="text-xs text-amber-600 font-mono">| {fav.special_numbers.join(", ")}</span>
                          )}
                        </div>
                        {fav.draw_games?.name && (
                          <div className="text-xs text-muted-foreground">{fav.draw_games.name}</div>
                        )}
                      </div>
                      <button
                        aria-label={`Usuń z ulubionych: ${fav.main_numbers.join(", ")}${fav.special_numbers?.length ? `, specjalne: ${fav.special_numbers.join(", ")}` : ""}`}
                        onClick={() => void handleDeleteFavorite(fav.id)}
                        className="text-muted-foreground hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Compliance footer at bottom of detail */}
          <ComplianceFooter />
        </>
      )}
    </div>
  );
}
