import { useMemo, useState } from "react";
import {
  useDrawGameInfos,
  useDrawGames,
  useDrawJackpotSnapshots,
  useDrawHighestWins,
  useDrawResults,
  useDrawSchedules,
} from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { BarChart3, Clock, Dices, Trophy } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { frequencyDistribution } from "@/features/domains/draws/stats";

function formatCurrency(amount: number | null): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(amount);
}

export default function DrawsCompareGamesPage() {
  const { data: games } = useDrawGames();
  const { data: gameInfos } = useDrawGameInfos();
  const [gameIds, setGameIds] = useState<string[]>(["", ""]);

  const toggleGame = (idx: number, gameId: string) => {
    const next = [...gameIds];
    next[idx] = gameId;
    setGameIds(next);
  };

  const gameData = gameIds.map((gid) => {
    const game = games?.find((g: { id: string }) => g.id === gid) ?? null;
    return { game, gid };
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Porównanie gier"
        description="Porównaj parametry, statystyki i wygrane dwóch gier obok siebie."
      />

      <div className="grid gap-6 md:grid-cols-2">
        {[0, 1].map((idx) => (
          <div key={idx} className="space-y-3">
            <select
              value={gameIds[idx]}
              onChange={(e) => toggleGame(idx, e.target.value)}
              className="w-full px-3 py-2 rounded border text-sm bg-background"
            >
              <option value="">Wybierz grę</option>
              {games?.map((g: { id: string; name: string }) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            {gameData[idx].game && <GameCard gameId={gameData[idx].gid} game={gameData[idx].game!} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function GameCard({
  gameId,
  game,
}: {
  gameId: string;
  game: {
    id: string;
    name: string;
    main_numbers_count: number;
    main_numbers_min: number;
    main_numbers_max: number;
    special_numbers_count: number;
    rules_summary: string | null;
  };
}) {
  const { data: gameInfos } = useDrawGameInfos();
  const { data: jackpots } = useDrawJackpotSnapshots(gameId, 5);
  const { data: highestWins } = useDrawHighestWins(gameId, 5);
  const { data: results } = useDrawResults(gameId, 200, 0);

  const gameInfo = gameInfos?.find((i) => i.game_id === gameId);
  const jackpot = jackpots?.[0];
  const topWin = highestWins?.[0];

  const freqData = useMemo(() => {
    if (!results?.data?.length) return [];
    const draws = (results.data as Array<{ main_numbers: number[] }>).map((r) => r.main_numbers);
    return frequencyDistribution(draws, game.main_numbers_min, game.main_numbers_max).slice(0, 10);
  }, [results, game]);

  return (
    <>
      <div className="rounded-xl border p-4">
        <div className="font-medium text-lg mb-2">{game.name}</div>
        <div className="text-sm text-muted-foreground space-y-1">
          <div>{game.rules_summary || `${game.main_numbers_count} z ${game.main_numbers_max}`}</div>
          <div>Cena: {gameInfo?.coupon_price_text ?? "—"}</div>
          <div>Kumulacja: {formatCurrency(jackpot?.jackpot_value ?? null)}</div>
          <div>Najwyższa wygrana: {formatCurrency(topWin?.amount_fixed ?? null)}</div>
        </div>
      </div>

      {freqData.length > 0 && (
        <div className="rounded-xl border p-4">
          <h3 className="text-sm font-medium mb-2">Top 10 częstotliwości</h3>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={freqData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <XAxis dataKey="number" tick={{ fontSize: 9 }} tickLine={false} />
                <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} width={24} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                <Bar dataKey="observed" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  );
}
