import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  useDrawGameInfos,
  useDrawGames,
  useDrawHighestWins,
  useDrawJackpotSnapshots,
  useDrawLatestResults,
  useDrawStatistics,
  useDrawSchedules,
  useUserFavorites,
  useDeleteFavorite,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawResult, NumberFrequency, UserDrawFavorite } from "@/features/domains/draws/types";
import { formatScheduleLabel, getNextDrawDate } from "@/features/domains/draws/utils";
import JackpotMeter from "@/components/draws/JackpotMeter";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import {
  Calendar,
  BarChart3,
  Dices,
  BookOpen,
  TrendingUp,
  Clock,
  Hash,
  Flame,
  Star,
  Trash2,
  ClipboardList,
  FolderOpen,
  MessageSquare,
  Gift,
  MapPin,
  Search,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { format, differenceInMilliseconds } from "date-fns";
import { pl } from "date-fns/locale";

const DAYS_PL = ["Niedz.", "Pon.", "Wt.", "Śr.", "Czw.", "Pt.", "Sob."];

function formatCurrency(amount: number | null, currency: string): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function CountdownBadge({
  schedule,
  timeZone,
}: {
  schedule: { day_of_week: number; draw_time: string; end_time?: string | null; interval_minutes?: number | null }[];
  timeZone: string;
}) {
  const [now, setNow] = useState(() => new Date());
  const next = useMemo(() => getNextDrawDate(schedule, timeZone), [now, schedule, timeZone]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(intervalId);
  }, []);

  if (!next) return <span className="text-xs text-muted-foreground">Brak harmonogramu</span>;

  const diff = differenceInMilliseconds(next.date, now);
  const totalMinutes = Math.max(0, Math.floor(diff / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return (
    <span className="text-xs font-medium text-primary">
      za {hours > 0 ? `${hours}h ` : ""}
      {minutes}min
    </span>
  );
}

function NumberBall({ number, variant = "main" }: { number: number; variant?: "main" | "special" }) {
  return (
    <span
      className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-mono font-bold ${
        variant === "special" ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" : "bg-muted"
      }`}
    >
      {number}
    </span>
  );
}

export default function DrawsDashboardPage() {
  const { data: games, isLoading: gamesLoading } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);

  const selectedGame = useMemo(() => games?.find((g: DrawGame) => g.id === gameId) ?? null, [games, gameId]);
  const orderedGames = useMemo(
    () => (games ?? []).slice().sort((a: DrawGame, b: DrawGame) => a.ui_order - b.ui_order),
    [games],
  );

  const { data: latestResults, isLoading: resultsLoading } = useDrawLatestResults(gameId, 5);
  const { data: stats } = useDrawStatistics(gameId);
  const { data: schedules, isLoading: schedulesLoading } = useDrawSchedules(gameId);
  const { data: gameInfos } = useDrawGameInfos();
  const { data: jackpots } = useDrawJackpotSnapshots(gameId, 5);
  const { data: highestWins } = useDrawHighestWins(gameId, 5);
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
  const topHighestWin = useMemo(() => {
    const wins = highestWins ?? [];
    return wins.reduce<(typeof wins)[number] | null>((best, current) => {
      if (!best) return current;
      return (current.amount_fixed ?? 0) > (best.amount_fixed ?? 0) ? current : best;
    }, null);
  }, [highestWins]);

  if (gamesLoading) return <LoadingState title="Analiza losowań" />;

  const handleDeleteFavorite = async (favoriteId: string) => {
    try {
      await deleteFavorite.mutateAsync(favoriteId);
      toast.success("Usunięto z ulubionych");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się usunąć z ulubionych");
    }
  };

  const quickLinks = [
    { to: "/draws/history", icon: Calendar, title: "Historia losowań", desc: "Przeglądaj archiwalne wyniki" },
    { to: "/draws/games", icon: FolderOpen, title: "Gry", desc: "Szczegóły i harmonogramy" },
    { to: "/draws/winnings", icon: ClipboardList, title: "Wygrane", desc: "Kwoty nagród i jackpoty" },
    {
      to: "/draws/statistics",
      icon: BarChart3,
      title: "Statystyki",
      desc: "Częstotliwości, trendy, hot/cold",
    },
    { to: "/draws/generator", icon: Dices, title: "Generator", desc: "Generuj zestawy analityczne" },
    { to: "/draws/ai", icon: MessageSquare, title: "AI", desc: "Wyjaśnienia wyników i kuponów" },
    { to: "/draws/analytics-lab", icon: BarChart3, title: "Analytics Lab", desc: "Testy losowości i symulacje" },
    { to: "/draws/catalog", icon: Gift, title: "Katalog", desc: "Zdrapki, gierki i Ekspres Losy" },
    { to: "/draws/check-numbers", icon: Search, title: "Sprawdź liczby", desc: "Porównaj z historią" },
    { to: "/draws/compare", icon: BarChart3, title: "Porównaj gry", desc: "Zestaw obok siebie" },
    { to: "/draws/dream", icon: Sparkles, title: "Sennik", desc: "AI interpretuje sen" },
    { to: "/draws/millionaire-sim", icon: TrendingUp, title: "Symulator", desc: "Sprawdź EV" },
    { to: "/draws/ai-vs-random", icon: Dices, title: "AI vs Random", desc: "Pojedynek strategii" },
    { to: "/draws/locations", icon: MapPin, title: "Lokalizacje", desc: "Punkty i oddziały" },
    { to: "/draws/tickets", icon: ClipboardList, title: "Moje kupony", desc: "Zapisane zestawy z generatora" },
    { to: "/draws/plays", icon: BookOpen, title: "Moje gry", desc: "Śledź koszty, wygrane i saldo" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Analiza losowań" description="Przegląd wyników, statystyk i narzędzi analitycznych." />

      {/* Game selector */}
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => setGameId(null)}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie
        </button>
        {orderedGames.map((g: DrawGame) => (
          <button
            key={g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState title="Ładowanie danych" />
      ) : !selectedGame ? (
        <>
          {/* Overview when no game selected — show all games + quick links */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {quickLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-xl border bg-card p-4 hover:border-primary/50 transition-colors"
              >
                <link.icon className="h-5 w-5 text-muted-foreground mb-2" />
                <div className="font-medium">{link.title}</div>
                <div className="text-sm text-muted-foreground">{link.desc}</div>
              </Link>
            ))}
          </div>

          <div className="rounded-xl border">
            <div className="p-4 border-b">
              <h3 className="font-medium">Dostępne gry</h3>
            </div>
            <div className="p-4">
              {!games?.length ? (
                <EmptyState title="Brak gier" description="Skontaktuj się z administratorem." />
              ) : (
                <div className="grid gap-2">
                  {orderedGames.map((game: DrawGame) =>
                    (() => {
                      const info = infoByGameId.get(game.id);

                      return (
                        <button
                          key={game.id}
                          onClick={() => setGameId(game.id)}
                          className="flex items-center justify-between rounded-lg border p-3 text-left hover:border-primary/50 transition-colors"
                        >
                          <div>
                            <div className="font-medium">{game.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {game.main_numbers_count} z {game.main_numbers_max}
                              {game.special_numbers_count > 0 ? ` + ${game.special_numbers_count}` : ""}
                            </div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              {info?.coupon_price_text ?? "Cena w przygotowaniu"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {info?.draws_label ?? "Brak opisu harmonogramu"}
                            </div>
                          </div>
                          <span
                            className={`text-xs px-2 py-0.5 rounded ${game.is_active ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}
                          >
                            {game.is_active ? "Aktywna" : "Nieaktywna"}
                          </span>
                        </button>
                      );
                    })(),
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Stats cards */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <Hash className="h-4 w-4" />
                Liczba losowań
              </div>
              <div className="text-2xl font-bold">{stats?.total_draws ?? "—"}</div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <Clock className="h-4 w-4" />
                Następne losowanie
              </div>
              <div className="text-2xl font-bold">
                {schedulesLoading ? (
                  "…"
                ) : schedules ? (
                  <CountdownBadge schedule={schedules} timeZone={selectedGame?.timezone ?? "Europe/Warsaw"} />
                ) : (
                  "—"
                )}
              </div>
              {schedulesLoading ? (
                <div className="text-xs text-muted-foreground mt-1">Ładowanie harmonogramu...</div>
              ) : (
                schedules &&
                schedules.length > 0 && (
                  <div className="text-xs text-muted-foreground mt-1">
                    {schedules.map((s) => `${DAYS_PL[s.day_of_week]} ${formatScheduleLabel(s)}`).join(", ")}
                  </div>
                )
              )}
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <Flame className="h-4 w-4" />
                Hot number
              </div>
              <div className="text-2xl font-bold">
                {stats?.hot_numbers?.[0] ? (
                  <span className="flex items-center gap-2">
                    <NumberBall number={stats.hot_numbers[0].number} />
                    <span className="text-sm text-muted-foreground">({stats.hot_numbers[0].count}x)</span>
                  </span>
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <TrendingUp className="h-4 w-4" />
                Zakres dat
              </div>
              <div className="text-sm font-medium">
                {stats?.date_from ? format(new Date(stats.date_from), "dd.MM.yy", { locale: pl }) : "—"}
                {" – "}
                {stats?.date_to ? format(new Date(stats.date_to), "dd.MM.yy", { locale: pl }) : "—"}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <TrendingUp className="h-4 w-4" />
                Aktualna kumulacja
              </div>
              <div className="text-2xl font-bold">{formatCurrency(latestJackpot?.jackpot_value ?? null, "PLN")}</div>
              <JackpotMeter current={latestJackpot?.jackpot_value ?? 0} max={maxJackpot} />
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <TrendingUp className="h-4 w-4" />
                Najwyższa wygrana
              </div>
              <div className="text-2xl font-bold">{formatCurrency(topHighestWin?.amount_fixed ?? null, "PLN")}</div>
              <div className="text-xs text-muted-foreground mt-1">{topHighestWin?.place ?? "Brak lokalizacji"}</div>
            </div>
          </div>

          {/* Frequency chart + latest results */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-xl border">
              <div className="p-4 border-b">
                <h3 className="font-medium flex items-center gap-2">
                  <BarChart3 className="h-4 w-4" />
                  Częstotliwość liczb głównych
                </h3>
              </div>
              <div className="p-4">
                {chartData.length === 0 ? (
                  <EmptyState
                    title="Brak danych"
                    description="Uruchom synchronizację i przelicz statystyki aby wygenerować wykres."
                  />
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10 }}
                          interval={chartData.length > 30 ? 4 : 0}
                          tickLine={false}
                        />
                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={28} />
                        <Tooltip
                          contentStyle={{ borderRadius: 8, fontSize: 12 }}
                          formatter={(value: number) => [`${value} razy`, "Wystąpienia"]}
                        />
                        <Bar dataKey="count" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={24} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border">
              <div className="p-4 border-b">
                <h3 className="font-medium flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Ostatnie wyniki
                </h3>
              </div>
              <div className="p-4 space-y-3">
                {!latestResults?.length ? (
                  <EmptyState title="Brak danych" description="Uruchom synchronizację aby zaimportować wyniki." />
                ) : (
                  latestResults.map((r: DrawResult & { draw_games?: { name: string } }) => (
                    <div key={r.id} className="space-y-1.5 pb-3 border-b last:border-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(r.draw_date), "dd.MM.yyyy", { locale: pl })}
                        </span>
                        <span className="text-xs text-muted-foreground">#{r.draw_system_id}</span>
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
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-2 text-sm">Najczęstsze liczby (Hot)</h3>
              <div className="flex flex-wrap gap-2">
                {stats?.hot_numbers?.length ? (
                  stats.hot_numbers.map((n: NumberFrequency, i: number) => (
                    <div key={i} className="flex items-center gap-1">
                      <NumberBall number={n.number} />
                      <span className="text-xs text-muted-foreground">{n.count}x</span>
                    </div>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">Przelicz statystyki aby zobaczyć</span>
                )}
              </div>
            </div>
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-2 text-sm">Najrzadsze liczby (Cold)</h3>
              <div className="flex flex-wrap gap-2">
                {stats?.cold_numbers?.length ? (
                  stats.cold_numbers.map((n: NumberFrequency, i: number) => (
                    <div key={i} className="flex items-center gap-1">
                      <NumberBall number={n.number} />
                      <span className="text-xs text-muted-foreground">{n.count}x</span>
                    </div>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">Przelicz statystyki aby zobaczyć</span>
                )}
              </div>
            </div>
          </div>

          {/* Favorites */}
          {favorites && favorites.length > 0 && (
            <div className="rounded-xl border">
              <div className="p-4 border-b flex items-center justify-between">
                <h3 className="font-medium flex items-center gap-2">
                  <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                  Ulubione zestawy
                </h3>
              </div>
              <div className="p-4 space-y-2">
                {favorites
                  .filter((f: any) => !gameId || f.game_id === gameId)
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
                        onClick={() => void handleDeleteFavorite(fav.id)}
                        className="text-muted-foreground hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Quick links */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {quickLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-xl border bg-card p-4 hover:border-primary/50 transition-colors"
              >
                <link.icon className="h-5 w-5 text-muted-foreground mb-2" />
                <div className="font-medium">{link.title}</div>
                <div className="text-sm text-muted-foreground">{link.desc}</div>
              </Link>
            ))}
          </div>
        </>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <p className="text-sm text-amber-800 dark:text-amber-200">
          Predikta to narzędzie analityczne i edukacyjne. Generator liczb służy wyłącznie celom rozrywkowym. Wyniki gier
          liczbowych są losowe — żadne narzędzie statystyczne ani AI nie jest w stanie ich przewidzieć z gwarantowaną
          skutecznością. Predikta nie gwarantuje żadnych wygranych.
        </p>
      </div>
    </div>
  );
}
