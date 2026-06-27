import { useMemo, useState } from "react";
import { useDrawGames, useDrawResults, useUserFavorites, useGeneratedSets } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Search, Trophy, Dices, Star, Sparkles, Share2 } from "lucide-react";
import ShareCard from "@/components/draws/ShareCard";

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(amount);
}

const PRIZES: Record<number, { label: string; amount: number }> = {
  6: { label: "Szóstka", amount: 10000000 },
  5: { label: "Piątka", amount: 5000 },
  4: { label: "Czwórka", amount: 150 },
  3: { label: "Trójka", amount: 24 },
};

function checkSet(mainNumbers: number[], allDraws: Array<{ main_numbers: number[]; draw_date: string }>) {
  const hits: { date: string; count: number }[] = [];
  const set = new Set(mainNumbers);
  for (const draw of allDraws) {
    const matchCount = draw.main_numbers.filter((n) => set.has(n)).length;
    if (matchCount >= 3) {
      hits.push({ date: draw.draw_date, count: matchCount });
    }
  }
  const distribution: Record<string, number> = {};
  let totalWinnings = 0;
  for (const h of hits) {
    distribution[`${h.count}x`] = (distribution[`${h.count}x`] ?? 0) + 1;
    if (PRIZES[h.count]) totalWinnings += PRIZES[h.count].amount;
  }
  return { hits: hits.length, distribution, totalWinnings };
}

function SetCard({
  label,
  numbers,
  gameName,
  allDraws,
}: {
  label: string;
  numbers: number[];
  gameName: string;
  allDraws: Array<{ main_numbers: number[]; draw_date: string }>;
}) {
  const result = useMemo(() => checkSet(numbers, allDraws), [numbers, allDraws]);
  return (
    <div className="rounded-xl border bg-card p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="font-medium text-sm truncate">{label}</div>
        <span className="text-xs text-muted-foreground">{gameName}</span>
      </div>
      <div className="font-mono text-sm">{numbers.join(", ")}</div>
      {result.hits > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm">
            <Trophy className="h-4 w-4 text-amber-500" />
            <span className="font-medium">{result.hits} trafionych losowań</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(result.distribution)
              .sort(([a], [b]) => parseInt(b) - parseInt(a))
              .map(([tier, count]) => (
                <span
                  key={tier}
                  className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700 dark:bg-green-900 dark:text-green-200"
                >
                  {tier}: {count}x
                </span>
              ))}
          </div>
          <div className="text-sm font-medium text-green-600">
            Łączna wygrana: {result.totalWinnings > 0 ? formatCurrency(result.totalWinnings) : "0,00 zł"}
          </div>
          <ShareCard
            numbers={numbers}
            label={label}
            hits={`${result.hits}x`}
            winnings={result.totalWinnings > 0 ? formatCurrency(result.totalWinnings) : "0,00 zł"}
            gameName={gameName}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Brak trafień w historii — żadne losowanie nie zawierało 3+ liczb z tego zestawu.
        </p>
      )}
    </div>
  );
}

export default function DrawsCheckNumbersPage() {
  const { data: games } = useDrawGames();
  const { data: favorites } = useUserFavorites();
  const { data: sets } = useGeneratedSets(200);
  const [gameId, setGameId] = useState<string | null>(null);
  const { data: results, isLoading } = useDrawResults(gameId, 1000, 0);

  const allDraws = useMemo(
    () => (results?.data ?? []) as Array<{ main_numbers: number[]; draw_date: string }>,
    [results],
  );

  const gameResults = useMemo(() => {
    if (!gameId) return [];
    return allDraws;
  }, [allDraws, gameId]);

  const items = useMemo(() => {
    const list: Array<{ label: string; numbers: number[]; gameId: string; gameName: string }> = [];
    for (const fav of favorites ?? []) {
      list.push({
        label: fav.label || `Ulubione #${fav.id.slice(0, 8)}`,
        numbers: fav.main_numbers,
        gameId: fav.game_id,
        gameName: fav.draw_games?.name ?? "—",
      });
    }
    for (const set of sets ?? []) {
      list.push({
        label: `${set.generation_mode} — ${new Date(set.created_at).toLocaleDateString("pl-PL")}`,
        numbers: set.main_numbers,
        gameId: set.game_id,
        gameName: "—",
      });
    }
    return list.filter((item) => !gameId || item.gameId === gameId);
  }, [favorites, sets, gameId]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sprawdź swoje liczby"
        description="Porównaj ulubione zestawy i zapisane kupony z historycznymi wynikami."
      />

      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => setGameId(null)}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie gry
        </button>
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

      {isLoading ? (
        <LoadingState title="Ładowanie wyników" />
      ) : !items.length ? (
        <EmptyState
          title="Brak zestawów"
          description="Dodaj ulubione liczby lub zapisz zestaw z generatora."
          icon={<Search className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item, i) => (
            <SetCard key={i} {...item} allDraws={gameResults} />
          ))}
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <p className="text-sm text-amber-800 dark:text-amber-200">
          ⚠ Wyniki są symulacją retrospektywną — pokazują, co by się stało, gdybyś grał tymi liczbami w przeszłości. Nie
          stanowią prognozy przyszłych wyników. Wszystkie gry liczbowe są losowe.
        </p>
      </div>
    </div>
  );
}
