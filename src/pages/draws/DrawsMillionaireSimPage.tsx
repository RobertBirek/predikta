import { useState, useMemo, useCallback, useRef } from "react";
import { useDrawGames, useDrawResults } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { Dices, Play, Square, TrendingDown, TrendingUp } from "lucide-react";

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(v);
}

export default function DrawsMillionaireSimPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(50);
  const [running, setRunning] = useState(false);
  const [balance, setBalance] = useState(1000);
  const [drawCount, setDrawCount] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const runningRef = useRef(false);
  const game = games?.find((g: { id: string }) => g.id === gameId);
  const { data: results, isLoading } = useDrawResults(gameId, 500, 0);

  const allDraws = useMemo(() => (results?.data ?? []) as Array<{ main_numbers: number[] }>, [results]);

  const startSim = useCallback(() => {
    if (!game || !allDraws.length) return;
    runningRef.current = true;
    setRunning(true);
    setBalance(1000);
    setDrawCount(0);
    setHistory([]);

    let bal = 1000;
    let count = 0;
    const hist: number[] = [1000];
    const interval = setInterval(() => {
      if (!runningRef.current) {
        clearInterval(interval);
        setRunning(false);
        return;
      }
      if (count >= 500) {
        clearInterval(interval);
        setRunning(false);
        return;
      }

      const draw = allDraws[count % allDraws.length];
      bal -= 3;
      const pick = new Set<number>();
      while (pick.size < game.main_numbers_count) {
        const r = Math.floor(Math.random() * (game.main_numbers_max - game.main_numbers_min + 1));
        pick.add(r + game.main_numbers_min);
      }
      const hits = draw.main_numbers.filter((n) => pick.has(n)).length;
      if (hits >= 3) {
        bal += [0, 0, 0, 24, 150, 5000, 10000000][hits] ?? 0;
      }
      count++;
      hist.push(bal);
      setBalance(bal);
      setDrawCount(count);
      setHistory([...hist]);
    }, speed);
  }, [game, allDraws, speed]);

  const stopSim = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
  }, []);

  const roi = drawCount > 0 ? ((balance - 1000) / (drawCount * 3)) * 100 : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Symulator milionera"
        description="Sprawdź, jak długo wytrzymasz grając losowo. Wynik jest zawsze ten sam — EV jest ujemne."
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
          description="Wybierz grę, aby rozpocząć symulację."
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
          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Budżet początkowy</div>
              <div className="text-lg font-semibold mt-1">{formatCurrency(1000)}</div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Aktualne saldo</div>
              <div className={`text-lg font-semibold mt-1 ${balance >= 1000 ? "text-green-600" : "text-red-600"}`}>
                {formatCurrency(balance)}
              </div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Losowania</div>
              <div className="text-lg font-semibold mt-1">{drawCount}</div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">ROI</div>
              <div className={`text-lg font-semibold mt-1 ${roi >= 0 ? "text-green-600" : "text-red-600"}`}>
                {roi.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <label className="text-sm">Prędkość:</label>
            <input
              type="range"
              min={10}
              max={200}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-32"
              disabled={running}
            />
            <span className="text-xs text-muted-foreground">{speed}ms</span>
            {!running ? (
              <button
                onClick={startSim}
                className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
              >
                <Play className="h-4 w-4" /> Start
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

          {/* Mini chart */}
          {history.length > 1 && (
            <div className="rounded-xl border p-4">
              <h3 className="font-medium text-sm mb-2">Saldo w czasie</h3>
              <div className="h-32 flex items-end gap-[1px]">
                {history
                  .filter((_, i) => i % Math.max(1, Math.floor(history.length / 60)) === 0)
                  .map((v, i) => {
                    const max = Math.max(...history, 1000);
                    const min = Math.min(...history, 0);
                    const range = max - min || 1;
                    const pct = ((v - min) / range) * 100;
                    return (
                      <div
                        key={i}
                        className="flex-1 rounded-t transition-all"
                        style={{ height: `${pct}%`, backgroundColor: v >= 1000 ? "#22c55e" : "#ef4444" }}
                        title={`${v.toFixed(0)} zł`}
                      />
                    );
                  })}
              </div>
            </div>
          )}

          {!running && drawCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                Po {drawCount} losowaniach straciłeś {formatCurrency(1000 - balance)}. EV gier liczbowych jest ujemne —
                żadna strategia tego nie zmieni.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
