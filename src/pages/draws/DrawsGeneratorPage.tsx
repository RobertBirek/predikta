import { useState, useCallback } from "react";
import { useDrawGames } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";

function generateNumbers(count: number, min: number, max: number): number[] {
  const pool = Array.from({ length: max - min + 1 }, (_, i) => i + min);
  const result: number[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return result.sort((a, b) => a - b);
}

export default function DrawsGeneratorPage() {
  const { data: games } = useDrawGames();
  const [gameId, setGameId] = useState<string | null>(null);
  const [main, setMain] = useState<number[]>([]);
  const [special, setSpecial] = useState<number[]>([]);

  const game = games?.find((g: any) => g.id === gameId);

  const doGenerate = useCallback(() => {
    if (!game) return;
    setMain(generateNumbers(game.main_numbers_count, game.main_numbers_min, game.main_numbers_max));
    if (game.special_numbers_count > 0) {
      setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
    } else {
      setSpecial([]);
    }
  }, [game]);

  return (
    <div className="space-y-4">
      <PageHeader title="Generator" description="Generuj zestawy liczb w celach analitycznych i rozrywkowych." />
      <div className="flex gap-2 flex-wrap">
        {games?.map((g: any) => (
          <button
            key={g.id}
            onClick={() => {
              setGameId(g.id);
              setMain([]);
              setSpecial([]);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>
      {!game ? (
        <EmptyState title="Wybierz grę" description="Wybierz grę aby wygenerować zestaw." />
      ) : (
        <div className="rounded-xl border p-6 max-w-md mx-auto text-center space-y-4">
          <div className="text-sm text-muted-foreground">
            {game.main_numbers_count} z {game.main_numbers_max}
            {game.special_numbers_count > 0 ? ` + ${game.special_numbers_count}` : ""}
          </div>
          <button
            onClick={doGenerate}
            className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90"
          >
            Generuj
          </button>
          {main.length > 0 && (
            <div className="space-y-2">
              <div className="flex gap-2 justify-center flex-wrap">
                {main.map((n, i) => (
                  <span
                    key={i}
                    className="w-10 h-10 rounded-full bg-muted flex items-center justify-center font-mono font-bold"
                  >
                    {n}
                  </span>
                ))}
              </div>
              {special.length > 0 && (
                <div className="flex gap-2 justify-center flex-wrap">
                  {special.map((n, i) => (
                    <span
                      key={i}
                      className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-mono font-bold"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="text-xs text-muted-foreground border-t pt-3">
            Generator służy wyłącznie celom rozrywkowym. Wyniki gier są losowe.
          </div>
        </div>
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
