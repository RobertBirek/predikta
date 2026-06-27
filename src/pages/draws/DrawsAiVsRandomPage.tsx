import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useDrawGames, useDrawResults, useDrawAiConsent } from "@/features/domains/draws/hooks";
import { generateNumbers, generateAntiPopularPick } from "@/features/domains/draws/utils";
import { generateStatisticalPick } from "@/features/domains/draws/utils";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { Play, Square, Dices, Sparkles, AlertTriangle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(v);
}

function simulateOneDraw(pick: number[], draw: number[], cost: number, prizes: Record<number, number>): number {
  const hitCount = draw.filter((n) => pick.includes(n)).length;
  return -cost + (prizes[hitCount] ?? 0);
}

export default function DrawsAiVsRandomPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(30);
  const [budget, setBudget] = useState(500);
  const { consent, setConsent } = useDrawAiConsent();
  const runningRef = useRef(false);
  const game = games?.find((g: { id: string }) => g.id === gameId);
  const { data: results, isLoading } = useDrawResults(gameId, 500, 0);
  const allDraws = useMemo(() => (results?.data ?? []) as Array<{ main_numbers: number[] }>, [results]);

  const [state, setState] = useState<{
    aiBalance: number;
    randomBalance: number;
    drawCount: number;
    aiHistory: number[];
    randomHistory: number[];
    aiWins: number;
    randomWins: number;
    aiHits: Record<string, number>;
    randomHits: Record<string, number>;
  } | null>(null);

  const runSimulation = useCallback(() => {
    if (!game || !allDraws.length) return;
    runningRef.current = true;
    setRunning(true);

    const max = game.main_numbers_max;
    const min = game.main_numbers_min;
    const count = game.main_numbers_count;
    const cost = 3;
    const prizes: Record<number, number> = { 6: 10000000, 5: 5000, 4: 150, 3: 24 };
    let aiBalance = budget,
      randomBalance = budget;
    let drawCount = 0;
    const aiHistory = [budget],
      randomHistory = [budget];
    let aiWins = 0,
      randomWins = 0;
    const aiHits: Record<string, number> = {};
    const randomHits: Record<string, number> = {};

    // Pre-generate all picks for speed
    const aiPicks: number[][] = [];
    const randomPicks: number[][] = [];
    const totalSims = Math.min(allDraws.length, 10000);

    for (let i = 0; i < totalSims; i++) {
      aiPicks.push(generateAntiPopularPick(count, min, max));
      randomPicks.push(generateNumbers(count, min, max));
    }

    const interval = setInterval(() => {
      if (!runningRef.current) {
        clearInterval(interval);
        setRunning(false);
        return;
      }

      for (let step = 0; step < 20 && drawCount < totalSims; step++, drawCount++) {
        const draw = allDraws[drawCount % allDraws.length].main_numbers;
        const r1 = simulateOneDraw(aiPicks[drawCount], draw, cost, prizes);
        const r2 = simulateOneDraw(randomPicks[drawCount], draw, cost, prizes);
        aiBalance += r1;
        randomBalance += r2;

        const hc1 = draw.filter((n) => aiPicks[drawCount].includes(n)).length;
        const hc2 = draw.filter((n) => randomPicks[drawCount].includes(n)).length;
        if (hc1 >= 3) {
          aiWins++;
          aiHits[`${hc1}x`] = (aiHits[`${hc1}x`] ?? 0) + 1;
        }
        if (hc2 >= 3) {
          randomWins++;
          randomHits[`${hc2}x`] = (randomHits[`${hc2}x`] ?? 0) + 1;
        }
      }

      aiHistory.push(aiBalance);
      randomHistory.push(randomBalance);
      setState({
        aiBalance,
        randomBalance,
        drawCount,
        aiHistory,
        randomHistory,
        aiWins,
        randomWins,
        aiHits,
        randomHits,
      });
      if (drawCount >= totalSims) {
        clearInterval(interval);
        setRunning(false);
      }
    }, speed);
  }, [game, allDraws, budget, speed]);

  const stopSim = useCallback(() => {
    runningRef.current = false;
  }, []);

  const aiRoi = state && state.drawCount > 0 ? ((state.aiBalance - budget) / (state.drawCount * 3)) * 100 : 0;
  const randomRoi = state && state.drawCount > 0 ? ((state.randomBalance - budget) / (state.drawCount * 3)) * 100 : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI vs Random: Pojedynek"
        description="Która strategia wygra? Spoiler: żadna. EV gier liczbowych jest ujemne."
      />

      <div className="flex gap-2 flex-wrap">
        {games?.map((g: { id: string; name: string }) => (
          <button
            key={g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {!game ? (
        <EmptyState
          title="Wybierz grę"
          description="Wybierz grę, aby rozpocząć pojedynek."
          icon={<Dices className="h-8 w-8" />}
        />
      ) : isLoading ? (
        <LoadingState title="Ładowanie danych" />
      ) : allDraws.length === 0 ? (
        <EmptyState
          title="Brak danych"
          description="Dodaj wyniki synchronizacji."
          icon={<Dices className="h-8 w-8" />}
        />
      ) : (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="text-sm font-medium">Budżet: {formatCurrency(budget)}</label>
            <input
              type="range"
              min={100}
              max={5000}
              step={100}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-32"
              disabled={running}
            />
            <label className="text-sm">Prędkość:</label>
            <input
              type="range"
              min={5}
              max={100}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-24"
              disabled={running}
            />
            {!running ? (
              <button
                onClick={runSimulation}
                className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
              >
                <Play className="h-4 w-4" /> Rozpocznij pojedynek
              </button>
            ) : (
              <button
                onClick={stopSim}
                className="px-4 py-2 bg-red-600 text-white rounded text-sm flex items-center gap-2"
              >
                <Square className="h-4 w-4" /> Stop
              </button>
            )}
          </div>

          {state && (
            <div className="grid gap-4 md:grid-cols-2">
              {/* AI side */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:bg-blue-950/30 dark:border-blue-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-blue-500" />
                  <h3 className="font-bold text-blue-700 dark:text-blue-300">Anti-popular (AI)</h3>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-white/70 dark:bg-background/70 p-2">
                    <span className="text-muted-foreground">Saldo</span>
                    <div
                      className={`text-lg font-bold ${state.aiBalance >= budget ? "text-green-600" : "text-red-600"}`}
                    >
                      {formatCurrency(state.aiBalance)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-background/70 p-2">
                    <span className="text-muted-foreground">ROI</span>
                    <div className={`text-lg font-bold ${aiRoi >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {aiRoi.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  Trafienia: {state.aiWins} |{" "}
                  {Object.entries(state.aiHits)
                    .sort()
                    .map(([k, v]) => `${k}=${v}`)
                    .join(", ")}
                </div>
                {state.aiHistory.length > 1 && (
                  <div className="h-20 flex items-end gap-[1px]">
                    {state.aiHistory
                      .filter((_, i) => i % Math.max(1, Math.floor(state.aiHistory.length / 40)) === 0)
                      .map((v, i) => {
                        const max = Math.max(...state.aiHistory, budget);
                        const min = Math.min(...state.aiHistory, 0);
                        const pct = ((v - min) / (max - min || 1)) * 100;
                        return (
                          <div
                            key={i}
                            className="flex-1 rounded-t"
                            style={{ height: `${pct}%`, backgroundColor: v >= budget ? "#22c55e" : "#3b82f6" }}
                          />
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Random side */}
              <div className="rounded-xl border border-green-200 bg-green-50/50 p-4 dark:bg-green-950/30 dark:border-green-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Dices className="h-5 w-5 text-green-500" />
                  <h3 className="font-bold text-green-700 dark:text-green-300">Losowa (Random)</h3>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-white/70 dark:bg-background/70 p-2">
                    <span className="text-muted-foreground">Saldo</span>
                    <div
                      className={`text-lg font-bold ${state.randomBalance >= budget ? "text-green-600" : "text-red-600"}`}
                    >
                      {formatCurrency(state.randomBalance)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-background/70 p-2">
                    <span className="text-muted-foreground">ROI</span>
                    <div className={`text-lg font-bold ${randomRoi >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {randomRoi.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  Trafienia: {state.randomWins} |{" "}
                  {Object.entries(state.randomHits)
                    .sort()
                    .map(([k, v]) => `${k}=${v}`)
                    .join(", ")}
                </div>
                {state.randomHistory.length > 1 && (
                  <div className="h-20 flex items-end gap-[1px]">
                    {state.randomHistory
                      .filter((_, i) => i % Math.max(1, Math.floor(state.randomHistory.length / 40)) === 0)
                      .map((v, i) => {
                        const max = Math.max(...state.randomHistory, budget);
                        const min = Math.min(...state.randomHistory, 0);
                        const pct = ((v - min) / (max - min || 1)) * 100;
                        return (
                          <div
                            key={i}
                            className="flex-1 rounded-t"
                            style={{ height: `${pct}%`, backgroundColor: v >= budget ? "#22c55e" : "#16a34a" }}
                          />
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>
              Losowania: {state?.drawCount ?? 0} / {Math.min(allDraws.length, 10000)}
            </span>
          </div>

          {state && !running && state.drawCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800 dark:text-amber-200 space-y-1">
                  <p className="font-medium">Wniosek: obie strategie przegrywają</p>
                  <p>
                    Anti-popular: {formatCurrency(state.aiBalance)} (ROI: {aiRoi.toFixed(1)}%)
                    {" vs "}
                    Losowa: {formatCurrency(state.randomBalance)} (ROI: {randomRoi.toFixed(1)}%)
                  </p>
                  <p>
                    Żadna strategia — ani AI, ani statystyka, ani system — nie jest w stanie pokonać ujemnego expected
                    value gier liczbowych. Różnice między strategiami to wyłącznie wariancja statystyczna.
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
