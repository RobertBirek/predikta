import { formatDrawDay } from "@/features/domains/draws/calendar";
import { LabOverview } from "@/components/draws/LabOverview";
import { StrategyLab } from "@/components/draws/StrategyLab";
import { DrawReport } from "@/components/draws/DrawReport";
import { PeriodAnalysis } from "@/components/draws/PeriodAnalysis";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDrawGames, useDrawResults } from "@/features/domains/draws/hooks";
import { supabase } from "@/integrations/supabase/client";
import {
  chiSquareTest,
  runsTest,
  autocorrelation,
  entropy,
  frequencyDistribution,
  pairFrequency,
  tripleFrequency,
  getTopSimilarDraws,
  simulateStrategy,
  moonPhase,
  spearmanCorrelation,
  memoryOfBallsTest,
  modulusTest,
} from "@/features/domains/draws/stats";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { BarChart3, AlertTriangle, BarChart, Sigma, Shuffle, Clock, History, GitCompare } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart as RechartBar, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";

import { ticketLimits } from "@/features/domains/draws/utils";

type AnalyticsDraw = {
  main_numbers: number[];
  draw_date?: string | null;
  draw_system_id?: number | string | null;
};

type DrawGapsResponse = Record<string, { gaps_ago: number; status: string; count: number }>;
type RpcResponse<T> = { data: T | null; error: { message?: string } | null };

function computeDrawGaps(gameId: string): Promise<RpcResponse<DrawGapsResponse>> {
  return supabase.rpc("compute_draw_gaps" as never, { p_game_id: gameId } as never) as unknown as Promise<
    RpcResponse<DrawGapsResponse>
  >;
}

export default function DrawsAnalyticsLabPage() {
  const { data: games, isError: gamesError } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const [simCount, setSimCount] = useState(1000);
  const [tab, setTab] = useState("randomness");

  const {
    data: results,
    isLoading,
    isError,
  } = useDrawResults(gameId, 200, 0, null, null, false, { enabled: !!gameId });
  const game = games?.find((g: { id: string }) => g.id === gameId);

  const allDraws = useMemo(() => (results?.data ?? []) as AnalyticsDraw[], [results]);

  const freqData = useMemo(() => {
    if (!game || !allDraws.length) return [];
    return frequencyDistribution(
      allDraws.map((d) => d.main_numbers),
      game.main_numbers_min,
      game.main_numbers_max,
    );
  }, [game, allDraws]);

  const chi2 = useMemo(() => {
    const k = allDraws[0]?.main_numbers.length;
    if (
      !freqData.length ||
      !k ||
      k >= freqData.length ||
      freqData[0].expected < 5 ||
      allDraws.some((d) => d.main_numbers.length !== k || new Set(d.main_numbers).size !== k)
    )
      return null;
    return chiSquareTest(
      freqData.map((f) => f.observed),
      freqData.map((f) => f.expected),
      k,
    );
  }, [freqData, allDraws]);

  const runs = useMemo(() => {
    const sums = allDraws.map((d) => d.main_numbers.reduce((a: number, b: number) => a + b, 0));
    if (sums.length < 10) return null;
    const result = runsTest(sums);
    return Math.min(result.n1, result.n2) >= 10 ? result : null;
  }, [allDraws]);

  const autoCorr = useMemo(() => {
    const sums = allDraws.map((d) => d.main_numbers.reduce((a: number, b: number) => a + b, 0));
    if (sums.length < 10) return null;
    return autocorrelation(sums, 20);
  }, [allDraws]);

  const ent = useMemo(() => {
    const allNumbers = allDraws.flatMap((d) => d.main_numbers);
    if (!allNumbers.length || !game) return null;
    return entropy(allNumbers, game.main_numbers_max - game.main_numbers_min + 1);
  }, [allDraws, game]);

  const pairData = useMemo(() => {
    if (tab !== "pairs" || !game || !allDraws.length) return [];
    return pairFrequency(
      allDraws.map((d) => d.main_numbers),
      game.main_numbers_min,
      game.main_numbers_max,
    );
  }, [game, allDraws, tab]);

  const tripleData = useMemo(() => {
    if (tab !== "pairs" || !game || !allDraws.length) return [];
    return tripleFrequency(
      allDraws.map((d) => d.main_numbers),
      game.main_numbers_min,
      game.main_numbers_max,
    );
  }, [game, allDraws, tab]);

  const [selectedDrawIdx, setSelectedDrawIdx] = useState(0);
  const similarDraws = useMemo(() => {
    if (!allDraws.length || selectedDrawIdx >= allDraws.length) return [];
    const draws = allDraws.map((d) => ({
      numbers: d.main_numbers,
      date: d.draw_date ?? undefined,
      drawSystemId: typeof d.draw_system_id === "number" ? d.draw_system_id : undefined,
    }));
    return getTopSimilarDraws(draws, selectedDrawIdx, 10);
  }, [allDraws, selectedDrawIdx]);

  const [simResult, setSimResult] = useState<ReturnType<typeof simulateStrategy> | null>(null);

  // Szalone hipotezy
  const moonData = useMemo(() => {
    const withDates = allDraws.map((d) => ({
      sum: d.main_numbers.reduce((a: number, b: number) => a + b, 0),
      date: new Date(d.draw_date ?? ""),
    }));
    const phases = withDates.map((d) => moonPhase(d.date));
    const sums = withDates.map((d) => d.sum);
    return phases.length > 3 ? spearmanCorrelation(phases, sums) : null;
  }, [allDraws]);

  const memoryData = useMemo(() => {
    if (!game) return null;
    return memoryOfBallsTest(
      allDraws.map((d) => d.main_numbers),
      game.main_numbers_max - game.main_numbers_min + 1,
    );
  }, [allDraws, game]);

  const modData = useMemo(() => {
    const ids = allDraws
      .map((draw) => Number(draw.draw_system_id))
      .filter((drawSystemId) => Number.isFinite(drawSystemId));
    if (ids.length < 10) return null;
    return modulusTest(ids, Math.min(20, Math.floor(ids.length / 5)));
  }, [allDraws]);

  const handleSimulate = () => {
    if (!game || !allDraws.length) return;
    const result = simulateStrategy(
      allDraws.map((d) => d.main_numbers),
      ticketLimits(game).max,
      game.main_numbers_min,
      game.main_numbers_max,
      simCount,
    );
    setSimResult(result);
  };

  const { data: gapData, isLoading: gapLoading } = useQuery({
    queryKey: ["draws", "gaps", "numbers", gameId],
    enabled: !!gameId && tab === "gaps",
    queryFn: async () => {
      const { data, error } = await computeDrawGaps(gameId!);
      if (error || !data) throw new Error("Nie udało się obliczyć odstępów.");
      return data;
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Analytics Lab"
        description="Edukacyjne narzędzia analityczne: testy losowości, symulacje i kombinatoryka."
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800 dark:text-amber-200">
            <p className="font-medium">Informacja edukacyjna</p>
            <p className="mt-1">
              Wszystkie wyniki analiz mają charakter edukacyjny i statystyczny. Żadne narzędzie analityczne ani AI nie
              jest w stanie przewidzieć wyników gier liczbowych z gwarantowaną skutecznością. Testy opisują badaną
              próbę. Nie dowodzą losowości ani przewagi żadnej strategii.
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button
          aria-pressed={!gameId}
          onClick={() => {
            setGameId(null);
            setSimResult(null);
          }}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie gry
        </button>
        {games?.map((g: { id: string; name: string }) => (
          <button
            key={g.id}
            aria-pressed={gameId === g.id}
            onClick={() => {
              setGameId(g.id);
              setSelectedDrawIdx(0);
              setSimResult(null);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {gamesError || isError ? (
        <p role="alert">Nie udało się pobrać danych do analizy.</p>
      ) : !gameId ? (
        <LabOverview
          openGame={(id) => {
            setGameId(id);
            setSelectedDrawIdx(0);
            setSimResult(null);
            setTab("strategies");
            window.scrollTo({ top: 0 });
          }}
        />
      ) : isLoading ? (
        <LoadingState title="Ładowanie danych" />
      ) : !allDraws.length ? (
        <EmptyState
          title="Brak danych"
          description="Dodaj wyniki synchronizacji przed uruchomieniem analiz."
          icon={<BarChart3 className="h-8 w-8" />}
        />
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="strategies">Laboratorium strategii</TabsTrigger>
            <TabsTrigger value="randomness">
              <Sigma className="h-3.5 w-3.5 mr-1.5" />
              Testy losowości
            </TabsTrigger>
            <TabsTrigger value="report">Raport</TabsTrigger>
            <TabsTrigger value="periods">Porównaj okresy</TabsTrigger>
            <TabsTrigger value="frequencies">
              <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
              Częstotliwości
            </TabsTrigger>
            <TabsTrigger value="pairs">
              <BarChart className="h-3.5 w-3.5 mr-1.5" />
              Pary i trójki
            </TabsTrigger>
            <TabsTrigger value="montecarlo">
              <Shuffle className="h-3.5 w-3.5 mr-1.5" />
              Monte Carlo
            </TabsTrigger>
            <TabsTrigger value="similarity">
              <GitCompare className="h-3.5 w-3.5 mr-1.5" />
              Podobieństwo
            </TabsTrigger>
            <TabsTrigger value="experiments">
              <AlertTriangle className="h-3.5 w-3.5 mr-1.5" />
              Eksperymenty
            </TabsTrigger>
            <TabsTrigger value="gaps">
              <Clock className="h-3.5 w-3.5 mr-1.5" />
              Gap analiza
            </TabsTrigger>
          </TabsList>

          <TabsContent value="strategies" className="mt-2">
            {game && <StrategyLab key={game.id} gameId={game.id} />}
          </TabsContent>
          {/* Randomness tests */}
          <TabsContent value="randomness" className="space-y-4 mt-2">
            <p className="text-sm">
              Próba: {allDraws.length} najnowszych zakwalifikowanych losowań (limit 200). Test χ² uwzględnia losowanie
              bez zwracania. Wartości p są przybliżone.
            </p>
            {!chi2 && <p>Za mało danych do testu χ² lub różne rozmiary losowań.</p>}
            {!runs && <p>Test serii wymaga co najmniej 10 sum powyżej średniej i 10 pozostałych.</p>}
            {chi2 && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Test chi-kwadrat (χ²)</h3>
                <div className="grid gap-3 md:grid-cols-3 mb-3">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Statystyka χ²</div>
                    <div className="text-lg font-mono">{chi2.chi2.toFixed(2)}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">p-value</div>
                    <div className={`text-lg font-mono ${chi2.pValue > 0.05 ? "text-green-600" : "text-amber-600"}`}>
                      {chi2.pValue.toFixed(4)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Stopnie swobody</div>
                    <div className="text-lg font-mono">{chi2.degreesOfFreedom}</div>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {chi2.pValue > 0.05
                    ? "W próbie nie wykryto istotnej różnicy częstości względem rozkładu jednostajnego."
                    : "Częstości w próbie odbiegają od rozkładu jednostajnego. Taki wynik może wystąpić losowo."}
                </p>
              </div>
            )}

            {runs && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Test serii (Runs test) — suma liczb w losowaniu</h3>
                <div className="grid gap-3 md:grid-cols-4 mb-3">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Liczba serii</div>
                    <div className="text-lg font-mono">{runs.runs}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Statystyka Z</div>
                    <div className="text-lg font-mono">{runs.z.toFixed(2)}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">p-value</div>
                    <div className={`text-lg font-mono ${runs.pValue > 0.05 ? "text-green-600" : "text-amber-600"}`}>
                      {runs.pValue.toFixed(4)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Rozkład</div>
                    <div className="text-lg font-mono">
                      n₁={runs.n1} n₂={runs.n2}
                    </div>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {runs.pValue > 0.05
                    ? "Brak podstaw do odrzucenia hipotezy o losowości sekwencji."
                    : "Sekwencja wykazuje odstępstwo od losowości."}
                </p>
              </div>
            )}

            {autoCorr && autoCorr.length > 0 && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Autokorelacja — suma liczb (lag 1–20)</h3>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartBar data={autoCorr} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                      <XAxis
                        dataKey="lag"
                        tick={{ fontSize: 10 }}
                        tickLine={false}
                        label={{ value: "Lag", position: "insideBottom", offset: -4 }}
                      />
                      <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={36} domain={[-1, 1]} />
                      <Tooltip
                        contentStyle={{ borderRadius: 8, fontSize: 12 }}
                        formatter={(value: number) => [value.toFixed(3), "ACF"]}
                      />
                      <Bar dataKey="acf" fill="hsl(var(--primary))" radius={[1, 1, 0, 0]} maxBarSize={16} />
                      <ReferenceLine y={autoCorr[0]?.bounds} stroke="red" strokeDasharray="3 3" />
                      <ReferenceLine y={-autoCorr[0]?.bounds} stroke="red" strokeDasharray="3 3" />
                    </RechartBar>
                  </ResponsiveContainer>
                </div>
                <div className="text-xs text-muted-foreground mt-2">
                  Czerwone linie — granice istotności (95%). Wartości poza granicami sugerują autokorelację.
                </div>
              </div>
            )}

            {ent != null && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Entropia Shannona</h3>
                <p className="text-sm">
                  Entropia wynosi <strong>{ent.toFixed(2)}</strong> bitów. Maksymalna entropia dla zakresu{" "}
                  {game?.main_numbers_min}–{game?.main_numbers_max} to{" "}
                  <strong>
                    {Math.log2((game?.main_numbers_max ?? 49) - (game?.main_numbers_min ?? 1) + 1).toFixed(2)}
                  </strong>
                  .
                </p>
              </div>
            )}
          </TabsContent>

          {/* Frequencies */}
          <TabsContent value="report" className="mt-2">
            <DrawReport gameId={gameId} />
          </TabsContent>
          <TabsContent value="periods" className="mt-2">
            {game && <PeriodAnalysis key={game.id} game={game} rows={allDraws} />}
          </TabsContent>
          <TabsContent value="frequencies" className="space-y-4 mt-2">
            {freqData.length > 0 && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Częstotliwość liczb</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartBar data={freqData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                      <XAxis dataKey="number" tick={{ fontSize: 9 }} tickLine={false} interval={2} />
                      <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={28} />
                      <Tooltip
                        contentStyle={{ borderRadius: 8, fontSize: 12 }}
                        formatter={(value: number) => [`${value}`, ""]}
                      />
                      <Bar
                        dataKey="observed"
                        fill="hsl(var(--primary))"
                        radius={[2, 2, 0, 0]}
                        maxBarSize={20}
                        name="Obserwowane"
                      />
                    </RechartBar>
                  </ResponsiveContainer>
                </div>
                {chi2 && (
                  <div className="text-sm text-muted-foreground mt-2">
                    χ² = {chi2.chi2.toFixed(2)}, p = {chi2.pValue.toFixed(4)} —{" "}
                    {chi2.pValue > 0.05 ? "zgodne z rozkładem jednostajnym" : "odchylenie od jednostajności"}
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* Pairs & Triples */}
          <TabsContent value="pairs" className="space-y-4 mt-2">
            {pairData.length > 0 && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Najczęstsze pary liczb</h3>
                <div className="space-y-1.5">
                  {pairData.slice(0, 20).map((p) => (
                    <div
                      key={`${p.pair[0]}-${p.pair[1]}`}
                      className="flex items-center justify-between text-sm py-1.5 border-b last:border-0"
                    >
                      <span className="font-mono">
                        {p.pair[0]} – {p.pair[1]}
                      </span>
                      <span className="text-muted-foreground">
                        {p.observed} wystąpień (oczekiwane: {p.expected})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {tripleData.length > 0 && (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium mb-3">Najczęstsze trójki liczb</h3>
                <div className="space-y-1.5">
                  {tripleData.slice(0, 15).map((t) => (
                    <div
                      key={`${t.triple[0]}-${t.triple[1]}-${t.triple[2]}`}
                      className="flex items-center justify-between text-sm py-1.5 border-b last:border-0"
                    >
                      <span className="font-mono">
                        {t.triple[0]} – {t.triple[1]} – {t.triple[2]}
                      </span>
                      <span className="text-muted-foreground">
                        {t.observed} wystąpień (oczekiwane: {t.expected})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* Monte Carlo */}
          <TabsContent value="montecarlo" className="space-y-4 mt-2">
            <div className="rounded-xl border p-4 space-y-3">
              <h3 className="font-medium">Symulacja Monte Carlo</h3>
              <p className="text-sm text-muted-foreground">
                Porównuje losowe zestawy liczb głównych z próbką {allDraws.length} losowań.
              </p>
              <div className="flex items-center gap-3">
                <label htmlFor="simulation-count" className="text-sm">
                  Liczba symulacji:
                </label>
                <select
                  id="simulation-count"
                  value={simCount}
                  onChange={(e) => {
                    setSimCount(Number(e.target.value));
                    setSimResult(null);
                  }}
                  className="px-2 py-1 rounded border text-sm bg-background"
                >
                  <option value={100}>100</option>
                  <option value={500}>500</option>
                  <option value={1000}>1000</option>
                  <option value={5000}>5000</option>
                </select>
                <button
                  onClick={handleSimulate}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
                >
                  <Shuffle className="h-4 w-4" /> Uruchom symulację
                </button>
              </div>
            </div>

            {simResult && (
              <div className="space-y-3">
                <div className="rounded-xl border p-4">
                  <h3 className="font-medium mb-3">Rozkład trafień</h3>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartBar
                        data={simResult.hitDistribution.map((count, i) => ({ hits: `${i}x`, count }))}
                        margin={{ top: 4, right: 4, left: -12, bottom: 0 }}
                      >
                        <XAxis dataKey="hits" tick={{ fontSize: 10 }} tickLine={false} />
                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={28} />
                        <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="count" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={32} />
                      </RechartBar>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    Trafienia w danych historycznych nie przewidują przyszłych losowań.
                  </p>
                </div>
              </div>
            )}
          </TabsContent>

          {/* Szalone hipotezy */}
          <TabsContent value="experiments" className="space-y-4 mt-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                🔬 Ta zakładka zawiera eksperymentalne hipotezy oznaczone naukowością ★☆☆☆☆–★★★☆☆. Żadna z nich nie ma
                potwierdzonej skuteczności predykcyjnej. Służą wyłącznie celom edukacyjnym.
              </p>
            </div>

            {/* Faza Księżyca */}
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-1">
                🌙 Faza Księżyca a suma losowania <span className="text-xs text-muted-foreground">★★☆☆☆</span>
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                Czy faza Księżyca koreluje z sumą wylosowanych liczb?
              </p>
              {moonData ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">Korelacja (Spearman)</div>
                    <div className="text-lg font-mono">{moonData.r.toFixed(3)}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">p-value</div>
                    <div
                      className={`text-lg font-mono ${(moonData.pValue ?? 1) > 0.05 ? "text-green-600" : "text-amber-600"}`}
                    >
                      {moonData.pValue?.toFixed(4) ?? "—"}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Za mało danych.</p>
              )}
              <p className="text-xs text-muted-foreground mt-2">
                {moonData?.pValue == null
                  ? "Za mało danych do oceny istotności."
                  : (moonData.pValue ?? 1) > 0.05
                    ? "Nie wykryto istotnej korelacji."
                    : "Uwaga: wykryto korelację (może być przypadkowa)."}
              </p>
            </div>

            {/* Pamięć kul */}
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-1">
                🎱 Pamięć kul <span className="text-xs text-muted-foreground">★★☆☆☆</span>
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                Czy liczba z poprzedniego losowania częściej pojawia się w następnym?
              </p>
              {memoryData && memoryData.n > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">χ²</div>
                    <div className="text-lg font-mono">{memoryData.chi2.toFixed(2)}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="text-xs text-muted-foreground">p-value</div>
                    <div
                      className={`text-lg font-mono ${(memoryData.pValue ?? 1) > 0.05 ? "text-green-600" : "text-amber-600"}`}
                    >
                      {memoryData.pValue?.toFixed(4) ?? "—"}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Za mało danych.</p>
              )}
            </div>

            {/* Modulo test */}
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-1">
                🔢 drawSystemId modulo X <span className="text-xs text-muted-foreground">★★☆☆☆</span>
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                Rozkład reszt z dzielenia identyfikatorów losowań. Test dotyczy numeracji. Próg po korekcie
                Bonferroniego: 0,05 podzielone przez liczbę testów.
              </p>
              {modData ? (
                <div className="space-y-1">
                  {modData.some((m) => m.pValue < 0.05 / modData.length) ? (
                    modData
                      .filter((m) => m.pValue < 0.05 / modData.length)
                      .slice(0, 5)
                      .map((m) => (
                        <div key={m.mod} className="flex justify-between text-sm py-1 border-b last:border-0">
                          <span className="font-mono">mod {m.mod}</span>
                          <span className="text-muted-foreground">
                            χ²={m.chi2.toFixed(2)}, p={m.pValue.toFixed(4)}
                          </span>
                        </div>
                      ))
                  ) : (
                    <p className="text-sm text-muted-foreground">Brak istotnych odchyleń w badanej numeracji.</p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Za mało danych.</p>
              )}
            </div>
          </TabsContent>

          {/* Gap analysis */}
          <TabsContent value="gaps" className="space-y-4 mt-2">
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-1">
                <History className="h-4 w-4 inline mr-1.5" />
                Analiza odstępów (Gap Analysis)
                <span className="text-xs text-muted-foreground ml-2">★★★★★</span>
              </h3>
              <p className="text-xs text-muted-foreground mb-4">
                Ile losowań upłynęło od ostatniego wystąpienia każdej liczby. Im wyższa wartość, tym dłużej liczba nie
                padała. Pełna historia po weryfikacji. „Cold” = 16 i więcej, „Normal” = 3–15, „Hot” = 0–2.
              </p>

              {gapLoading ? (
                <p className="text-sm text-muted-foreground">Ładowanie danych...</p>
              ) : gapData ? (
                <>
                  <div className="grid gap-2 mb-4">
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(gapData)
                        .sort(([, a], [, b]) => b.gaps_ago - a.gaps_ago)
                        .slice(0, 10)
                        .map(([num, item]) => (
                          <div
                            key={num}
                            className={`rounded-lg px-3 py-2 text-sm font-mono ${
                              item.status === "cold"
                                ? "bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 border border-red-200"
                                : item.status === "hot"
                                  ? "bg-green-50 dark:bg-green-950 text-green-700 dark:text-green-300 border border-green-200"
                                  : "bg-muted"
                            }`}
                          >
                            <span className="font-bold">{num}</span>
                            <span className="ml-2 text-xs opacity-75">
                              {item.gaps_ago < 0 ? "Brak wystąpień" : `${item.gaps_ago} los.`}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartBar
                        data={Object.entries(gapData)
                          .filter(([, item]) => item.gaps_ago >= 0)
                          .map(([num, item]) => ({ name: num, gap: item.gaps_ago, status: item.status }))
                          .sort((a, b) => b.gap - a.gap)}
                        margin={{ top: 4, right: 4, left: -8, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 9 }}
                          interval={Math.max(1, Math.floor(Object.keys(gapData).length / 30))}
                          tickLine={false}
                        />
                        <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} width={24} />
                        <Tooltip
                          contentStyle={{ borderRadius: 8, fontSize: 12 }}
                          formatter={(value: number) => [`${value} losowań`, "Odstęp"]}
                        />
                        <Bar dataKey="gap" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={16} />
                      </RechartBar>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid gap-2 md:grid-cols-3 mt-4">
                    <div className="rounded-lg bg-red-50 dark:bg-red-950 p-3 border border-red-200">
                      <div className="text-xs text-red-600 dark:text-red-400 font-medium">Cold (16+ los.)</div>
                      <div className="text-xl font-bold text-red-700 dark:text-red-300">
                        {Object.values(gapData).filter((g) => g.status === "cold").length}
                      </div>
                      <div className="text-xs text-red-600/60">liczb</div>
                    </div>
                    <div className="rounded-lg bg-muted p-3">
                      <div className="text-xs text-muted-foreground font-medium">Normal (3–15 los.)</div>
                      <div className="text-xl font-bold">
                        {Object.values(gapData).filter((g) => g.status === "normal").length}
                      </div>
                      <div className="text-xs text-muted-foreground/60">liczb</div>
                    </div>
                    <div className="rounded-lg bg-green-50 dark:bg-green-950 p-3 border border-green-200">
                      <div className="text-xs text-green-600 dark:text-green-400 font-medium">Hot (0–2 los.)</div>
                      <div className="text-xl font-bold text-green-700 dark:text-green-300">
                        {Object.values(gapData).filter((g) => g.status === "hot").length}
                      </div>
                      <div className="text-xs text-green-600/60">liczb</div>
                    </div>
                  </div>
                </>
              ) : (
                <p role="alert">Nie udało się obliczyć odstępów.</p>
              )}
            </div>
          </TabsContent>

          {/* Similarity */}
          <TabsContent value="similarity" className="space-y-4 mt-2">
            <div className="rounded-xl border p-4">
              <h3 className="font-medium mb-1">
                <GitCompare className="h-4 w-4 inline mr-1.5" />
                Podobieństwo losowań (Jaccard Index)
                <span className="text-xs text-muted-foreground ml-2">★★★★☆</span>
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                Dla wybranego losowania znajdź N najbardziej podobnych. Jaccard = |A ∩ B| / |A ∪ B|.
              </p>

              {allDraws.length > 0 && (
                <div className="mb-4">
                  <label htmlFor="reference-draw" className="text-xs text-muted-foreground block mb-1">
                    Losowanie odniesienia:
                  </label>
                  <select
                    id="reference-draw"
                    value={selectedDrawIdx}
                    onChange={(e) => setSelectedDrawIdx(Number(e.target.value))}
                    className="w-full rounded-lg border bg-card p-2 text-sm"
                  >
                    {allDraws.slice(0, 200).map((d, i) => (
                      <option key={i} value={i}>
                        #{d.draw_system_id ?? i} –{" "}
                        {d.draw_date ? formatDrawDay(d.draw_date) : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {similarDraws.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs text-muted-foreground mb-2">
                    Top 10 najbardzie podobnych do losowania #
                    {allDraws[selectedDrawIdx]?.draw_system_id ?? selectedDrawIdx}:
                  </div>
                  {similarDraws.map((s, i) => (
                    <div key={i} className="flex items-center justify-between text-sm py-1.5 border-b last:border-0">
                      <span className="font-mono">
                        #{s.drawSystemId ?? s.index} – {s.date ? formatDrawDay(s.date) : "—"}
                      </span>
                      <span className="text-muted-foreground">
                        podobieństwo:{" "}
                        <strong className={s.similarity > 0.15 ? "text-amber-600" : ""}>
                          {Math.round(s.similarity * 100)}%
                        </strong>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
