import { formatDrawDay } from "@/features/domains/draws/calendar";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Calendar,
  Clock,
  Dices,
  FileText,
  BarChart3,
  BookOpen,
  Sparkles,
  Trophy,
  Hash,
  Info,
  Bell,
  BellOff,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  useCreateDrawAiExplanation,
  useDrawAiConsent,
  useDrawGameInfos,
  useDrawGames,
  useDrawHighestWins,
  useDrawJackpotSnapshots,
  useDrawLatestResults,
  useDrawResults,
  useDrawSchedules,
  useDrawAiExplanations,
  useDrawSubscription,
  useToggleDrawSubscription,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawResult } from "@/features/domains/draws/types";
import { formatDrawDateTime, formatScheduleLabel, getNextDrawDate } from "@/features/domains/draws/utils";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import { useHasPermission } from "@/hooks/useHasPermission";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

const DAYS_PL = ["Niedz.", "Pon.", "Wt.", "Śr.", "Czw.", "Pt.", "Sob."];

function formatCurrency(amount: number | null, currency: string): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function ResultRow({
  result,
  canExplain,
  isExplaining,
  onExplain,
}: {
  result: DrawResult;
  canExplain: boolean;
  isExplaining: boolean;
  onExplain: (resultId: string) => void;
}) {
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{formatDrawDay(result.draw_date)}</span>
        <span>#{result.draw_system_id}</span>
        {result.draw_result_tiers?.length ? <span>{result.draw_result_tiers.length} st.</span> : null}
      </div>
      <div className="font-mono text-sm">
        {result.main_numbers?.join(", ")}
        {result.special_numbers?.length ? (
          <span className="text-amber-600"> | {result.special_numbers.join(", ")}</span>
        ) : null}
      </div>
      {result.draw_result_tiers?.length ? (
        <div className="space-y-1 border-t pt-2 text-sm">
          {result.draw_result_tiers.slice(0, 2).map((tier) => (
            <div key={tier.id} className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">{tier.tier_label}</span>
              <span className="font-mono">{formatCurrency(tier.prize_amount, tier.currency)}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex justify-end pt-1">
        {canExplain ? (
          <button
            type="button"
            onClick={() => onExplain(result.id)}
            disabled={isExplaining}
            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isExplaining ? "Generowanie..." : "Wyjaśnij AI"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function DrawsGameDetailsPage() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState("overview");
  const { consent, setConsent } = useDrawAiConsent();
  const { allowed: canUseAi, loading: aiPermissionLoading } = useHasPermission("ai.runtime.invoke");
  const catalog = useDrawGames();
  const { data: games, isLoading } = catalog;
  const { data: gameInfos } = useDrawGameInfos();
  const createExplanation = useCreateDrawAiExplanation();
  const { data: aiExplanations } = useDrawAiExplanations(gameId, 5);
  const subscriptionQuery = useDrawSubscription(gameId ?? null);
  const { data: subscription } = subscriptionQuery;
  const toggleSubscription = useToggleDrawSubscription();

  const game = useMemo(() => games?.find((item: DrawGame) => item.id === gameId) ?? null, [games, gameId]);

  const { data: schedules, isLoading: schedulesLoading } = useDrawSchedules(game?.id ?? null);
  const latest = useDrawLatestResults(game?.id ?? null, 6);
  const { data: latestResults } = latest;
  const history = useDrawResults(game?.id ?? null, 50, 0, null, null, false, { enabled: !!game });
  const { data: allResults } = history;
  const { data: jackpots } = useDrawJackpotSnapshots(game?.id ?? null, 10);
  const { data: highestWins } = useDrawHighestWins(game?.id ?? null, 10);

  const nextDraw = useMemo(
    () => getNextDrawDate(schedules ?? [], game?.timezone ?? "Europe/Warsaw"),
    [game?.timezone, schedules],
  );

  const gameInfo = useMemo(() => gameInfos?.find((item) => item.game_id === game?.id) ?? null, [game?.id, gameInfos]);
  const latestJackpot = jackpots?.[0] ?? null;
  const topHighestWin = useMemo(() => {
    const wins = highestWins ?? [];
    return wins.reduce<(typeof wins)[number] | null>((best, current) => {
      if (!best) return current;
      return (current.amount_fixed ?? 0) > (best.amount_fixed ?? 0) ? current : best;
    }, null);
  }, [highestWins]);

  // Frequency chart data for stats tab
  const freqData = useMemo(() => {
    const all = allResults?.data ?? [];
    const counter = new Map<number, number>();
    for (const r of all) {
      for (const n of r.main_numbers ?? []) {
        counter.set(n, (counter.get(n) ?? 0) + 1);
      }
    }
    return Array.from(counter.entries())
      .map(([number, count]) => ({ number, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  }, [allResults]);

  const handleExplainResult = async (resultId: string) => {
    if (!consent || createExplanation.isPending) return;
    setConsent(false);
    try {
      await createExplanation.mutateAsync({ kind: "result", source_id: resultId, consent_given: consent });
      toast.success("Dodano wyjaśnienie AI");
      navigate(`/draws/ai?game_id=${game?.id ?? ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się wygenerować wyjaśnienia AI");
    }
  };

  if (isLoading) return <LoadingState title="Ładowanie gry" />;
  if (catalog.isError) return <ReadError what="listy gier" retry={catalog.refetch} />;

  if (!game) {
    return (
      <EmptyState
        title="Nie znaleziono gry"
        description="Wybrana gra nie istnieje lub została wyłączona."
        icon={<FileText className="h-8 w-8" />}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <PageHeader title={game.name} description={game.rules_summary || "Szczegóły gry i analiza."} />
        <button
          type="button"
          aria-pressed={!!subscription?.notify_new_results}
          aria-label="Subskrybuj nowe wyniki"
          disabled={toggleSubscription.isPending || subscriptionQuery.isLoading || subscriptionQuery.isError}
          onClick={async () => {
            const current = !!subscription?.notify_new_results;
            try {
              await toggleSubscription.mutateAsync({
                game_id: game.id,
                notify_new_results: !current,
                notify_jackpots: subscription?.notify_jackpots ?? false,
              });
              toast.success(current ? "Anulowano subskrypcję" : "Subskrypcja włączona");
            } catch {
              toast.error("Nie udało się zmienić subskrypcji.");
            }
          }}
          className={`p-2 rounded border hover:bg-muted transition-colors ${subscription?.notify_new_results ? "bg-primary/10 text-primary border-primary/30" : ""}`}
          title={subscription?.notify_new_results ? "Anuluj subskrypcję" : "Subskrybuj nowe wyniki"}
        >
          {subscription?.notify_new_results ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </button>
      </div>

      {subscriptionQuery.isError && <ReadError what="subskrypcji" retry={subscriptionQuery.refetch} />}
      {/* Summary cards - always visible */}
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Format</div>
          <div className="font-medium">
            {game.main_numbers_count} z {game.main_numbers_max}
            {game.special_numbers_count > 0 ? ` + ${game.special_numbers_count}` : ""}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">{gameInfo?.coupon_price_text ?? "—"}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground mb-1">
            <Clock className="h-3.5 w-3.5" /> Następne losowanie
          </div>
          <div className="font-medium">{formatDrawDateTime(nextDraw?.date ?? null, game.timezone)}</div>
          <div className="text-sm text-muted-foreground mt-1">
            {schedulesLoading
              ? "..."
              : schedules?.length
                ? schedules.map((s) => `${DAYS_PL[s.day_of_week]}`).join(", ")
                : "—"}
          </div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Aktualna kumulacja</div>
          <div className="font-medium">{formatCurrency(latestJackpot?.jackpot_value ?? null, "PLN")}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Najwyższa wygrana</div>
          <div className="font-medium">{formatCurrency(topHighestWin?.amount_fixed ?? null, "PLN")}</div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">
            <Info className="h-3.5 w-3.5 mr-1.5" />
            Przegląd
          </TabsTrigger>
          <TabsTrigger value="history">
            <Calendar className="h-3.5 w-3.5 mr-1.5" />
            Wyniki
          </TabsTrigger>
          <TabsTrigger value="winnings">
            <Trophy className="h-3.5 w-3.5 mr-1.5" />
            Wygrane
          </TabsTrigger>
          <TabsTrigger value="statistics">
            <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
            Statystyki
          </TabsTrigger>
          <TabsTrigger value="generator">
            <Dices className="h-3.5 w-3.5 mr-1.5" />
            Generator
          </TabsTrigger>
          <TabsTrigger value="ai">
            <Sparkles className="h-3.5 w-3.5 mr-1.5" />
            AI
          </TabsTrigger>
        </TabsList>

        {/* Overview tab */}
        <TabsContent value="overview" className="space-y-4 mt-2">
          <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-medium">Harmonogram</h3>
              </div>
              {schedulesLoading ? (
                <p className="text-sm text-muted-foreground">Ładowanie harmonogramu...</p>
              ) : !schedules?.length ? (
                <p className="text-sm text-muted-foreground">Brak aktywnych terminów losowań.</p>
              ) : (
                <div className="grid gap-2">
                  {schedules.map((schedule) => (
                    <div key={schedule.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                      <span>{DAYS_PL[schedule.day_of_week]}</span>
                      <span className="font-mono">{formatScheduleLabel(schedule)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                Strefa czasowa: {game.timezone} | {gameInfo?.draws_label ?? ""}
              </div>
            </div>
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Hash className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-medium">Zasady</h3>
              </div>
              <p className="text-sm text-muted-foreground whitespace-pre-line">
                {game.rules_summary || "Brak opisu zasad dla tej gry."}
              </p>
            </div>
          </div>

          {/* Quick links */}
          <div className="grid gap-3 md:grid-cols-3">
            <Link
              to={`/draws/history?game_id=${game.id}`}
              className="rounded-xl border p-4 hover:border-primary/50 transition-colors"
            >
              <Calendar className="h-4 w-4 mb-1" />
              <div className="font-medium text-sm">Historia</div>
              <div className="text-xs text-muted-foreground">Archiwalne wyniki dla tej gry.</div>
            </Link>
            <Link
              to={`/draws/winnings?game_id=${game.id}`}
              className="rounded-xl border p-4 hover:border-primary/50 transition-colors"
            >
              <Trophy className="h-4 w-4 mb-1" />
              <div className="font-medium text-sm">Wygrane</div>
              <div className="text-xs text-muted-foreground">Jackpoty i największe wygrane.</div>
            </Link>
            <Link
              to={`/draws/generator?game_id=${game.id}`}
              className="rounded-xl border p-4 hover:border-primary/50 transition-colors"
            >
              <Dices className="h-4 w-4 mb-1" />
              <div className="font-medium text-sm">Generator</div>
              <div className="text-xs text-muted-foreground">Generuj zestawy dla tej gry.</div>
            </Link>
          </div>

          {latest.isError ? (
            <ReadError what="ostatnich wyników" retry={latest.refetch} />
          ) : (
            latestResults &&
            latestResults.length > 0 && (
              <div className="rounded-xl border p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-medium">Ostatnie wyniki</h3>
                </div>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {latestResults.slice(0, 6).map((result) => (
                    <ResultRow
                      key={result.id}
                      result={result}
                      canExplain={canUseAi && consent}
                      isExplaining={createExplanation.isPending}
                      onExplain={handleExplainResult}
                    />
                  ))}
                </div>
              </div>
            )
          )}
        </TabsContent>

        {/* History tab */}
        <TabsContent value="history" className="space-y-4 mt-2">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Wyniki losowań</h3>
            <Link to={`/draws/history?game_id=${game.id}`} className="text-sm text-primary hover:underline">
              Pełna historia →
            </Link>
          </div>
          {history.isError ? (
            <ReadError what="wyników" retry={history.refetch} />
          ) : history.isLoading ? (
            <LoadingState />
          ) : !allResults?.data?.length ? (
            <EmptyState
              title="Brak wyników"
              description="Brak zapisanych wyników dla tej gry."
              icon={<Calendar className="h-8 w-8" />}
            />
          ) : (
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {(allResults.data as DrawResult[]).slice(0, 30).map((result) => (
                <ResultRow
                  key={result.id}
                  result={result}
                  canExplain={canUseAi && consent}
                  isExplaining={createExplanation.isPending}
                  onExplain={handleExplainResult}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Winnings tab */}
        <TabsContent value="winnings" className="space-y-4 mt-2">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Aktualna kumulacja</div>
              <div className="mt-2 text-2xl font-semibold">
                {formatCurrency(latestJackpot?.jackpot_value ?? null, "PLN")}
              </div>
              {latestJackpot?.next_draw_at && (
                <div className="text-xs text-muted-foreground mt-1">
                  Następna szansa: {formatDrawDay(latestJackpot.next_draw_at)}
                </div>
              )}
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Najwyższa wygrana</div>
              <div className="mt-2 text-2xl font-semibold">
                {formatCurrency(topHighestWin?.amount_fixed ?? null, "PLN")}
              </div>
              <div className="text-xs text-muted-foreground mt-1">{topHighestWin?.place ?? "—"}</div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Jackpot +</div>
              <div className="mt-2 text-2xl font-semibold">
                {formatCurrency(latestJackpot?.jackpot_plus_value ?? null, "PLN")}
              </div>
            </div>
          </div>
          {highestWins && highestWins.length > 1 && (
            <div className="rounded-xl border p-4">
              <h3 className="font-medium text-sm mb-3">Historia największych wygranych</h3>
              <div className="space-y-2">
                {highestWins.slice(0, 10).map((w) => (
                  <div key={w.id} className="flex items-center justify-between text-sm border-b pb-2 last:border-0">
                    <span className="text-muted-foreground">{w.place || "—"}</span>
                    <span className="font-mono">{formatCurrency(w.amount_fixed ?? null, "PLN")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <Link to={`/draws/winnings?game_id=${game.id}`} className="text-sm text-primary hover:underline">
            Szczegóły wygranych →
          </Link>
        </TabsContent>

        {/* Statistics tab */}
        <TabsContent value="statistics" className="space-y-4 mt-2">
          <div className="rounded-xl border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium text-sm">Częstotliwość liczb</h3>
              <Link to={`/draws/statistics?game_id=${game.id}`} className="text-sm text-primary hover:underline">
                Pełne statystyki →
              </Link>
            </div>
            {history.isError ? (
              <ReadError what="wyników" retry={history.refetch} />
            ) : history.isLoading ? (
              <LoadingState />
            ) : freqData.length === 0 ? (
              <EmptyState
                title="Brak danych"
                description="Dodaj wyniki synchronizacji aby zobaczyć statystyki."
                icon={<BarChart3 className="h-8 w-8" />}
              />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={freqData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                    <XAxis dataKey="number" tick={{ fontSize: 10 }} tickLine={false} />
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
        </TabsContent>

        {/* Generator tab */}
        <TabsContent value="generator" className="space-y-4 mt-2">
          <div className="rounded-xl border p-4">
            <div className="flex items-center gap-2 mb-3">
              <Dices className="h-4 w-4 text-muted-foreground" />
              <h3 className="font-medium">Generator dla {game.name}</h3>
            </div>
            <div className="text-sm text-muted-foreground mb-3">
              {game.main_numbers_count} z {game.main_numbers_max}
              {game.special_numbers_count > 0
                ? ` + ${game.special_numbers_count} z ${game.special_numbers_min}–${game.special_numbers_max}`
                : ""}
            </div>
            <Link
              to={`/draws/generator?game_id=${game.id}`}
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90"
            >
              <Dices className="h-4 w-4" /> Otwórz generator
            </Link>
          </div>
        </TabsContent>

        {/* AI tab */}
        <TabsContent value="ai" className="space-y-4 mt-2">
          {aiPermissionLoading ? null : canUseAi ? (
            <>
              <div className="rounded-xl border p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-medium">Zgoda na AI</h3>
                </div>
                <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                  <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
                  <span className="leading-6 text-muted-foreground">
                    Zgadzam się na wysłanie kontekstu wybranego wyniku do dostawcy AI w celu przygotowania wyjaśnienia.
                    Zgoda dotyczy jednego wysłania.
                  </span>
                </label>
              </div>

              {aiExplanations && aiExplanations.length > 0 && (
                <div className="rounded-xl border p-4 space-y-3">
                  <h3 className="font-medium text-sm">Ostatnie wyjaśnienia AI</h3>
                  <div className="space-y-2">
                    {aiExplanations.map((ex) => (
                      <div key={ex.id} className="rounded-lg border p-3 text-sm">
                        <div className="text-xs text-muted-foreground">
                          {new Date(ex.created_at).toLocaleDateString("pl-PL")}
                          {ex.consent_given ? " • zgoda" : " • brak zgody"}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground line-clamp-3">{ex.explanation}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <Link to={`/draws/ai?game_id=${game.id}`} className="text-sm text-primary hover:underline">
                Pełny panel AI →
              </Link>
            </>
          ) : (
            <EmptyState
              title="AI niedostępne"
              description="Nie masz uprawnień do korzystania z AI."
              icon={<Sparkles className="h-8 w-8" />}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
