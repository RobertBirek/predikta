import { useState } from "react";
import { useDrawGames, useDrawResults } from "@/features/domains/draws/hooks";
import { generateNumbers, ticketLimits } from "@/features/domains/draws/utils";
import type { DrawGame, DrawResult } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";

function simulate(game: DrawGame, draws: DrawResult[], high: boolean) {
  const count = ticketLimits(game).max;
  const counts = new Map<string, number>();
  for (const draw of draws) {
    const main = generateNumbers(count, high ? 32 : game.main_numbers_min, game.main_numbers_max);
    const extra = generateNumbers(
      game.special_numbers_count,
      game.special_numbers_min ?? 1,
      game.special_numbers_max ?? 0,
    );
    const hits = main.filter((n) => draw.main_numbers.includes(n)).length;
    const bonus = extra.filter((n) => draw.special_numbers?.includes(n)).length;
    const key = `${hits}+${bonus}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => b.localeCompare(a, "pl", { numeric: true }));
}

function Experiment({ game, compare }: { game: DrawGame; compare: boolean }) {
  const { data, isLoading, isError } = useDrawResults(game.id, 500, 0);
  const [results, setResults] = useState<ReturnType<typeof simulate>[]>([]);
  if (isLoading) return <p role="status">Ładowanie wyników…</p>;
  if (isError) return <p role="alert">Nie udało się pobrać wyników.</p>;
  if (!data?.data.length) return <p>Brak wyników do porównania.</p>;
  const draws = data.data;
  const count = ticketLimits(game).max;
  if (compare && game.main_numbers_max - 31 < count) return <p>Za mało liczb powyżej 31 dla tej gry.</p>;
  return (
    <>
      <p>
        Próba obejmuje {draws.length} ostatnich losowań. W każdym losowaniu wybieramy {count} liczb głównych i{" "}
        {game.special_numbers_count} dodatkowych.
      </p>
      <button
        className="rounded bg-primary px-4 py-2 text-primary-foreground"
        onClick={() => setResults((compare ? [false, true] : [false]).map((high) => simulate(game, draws, high)))}
      >
        Uruchom symulację
      </button>
      <div aria-live="polite" className="grid gap-4 md:grid-cols-2">
        {results.map((rows, i) => (
          <section key={i} className="rounded-xl border bg-card p-4">
            <h2 className="font-semibold">{i ? "Liczby powyżej 31" : "Cała pula"}</h2>
            <table className="mt-3 w-full text-sm text-left">
              <thead>
                <tr>
                  <th>Trafienia główne + dodatkowe</th>
                  <th>Losowania</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([hits, n]) => (
                  <tr key={hits} className="border-t">
                    <td className="py-2">{hits}</td>
                    <td>{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </>
  );
}

export default function DrawSimulation({ compare = false }: { compare?: boolean }) {
  const { data: games, isError } = useDrawGames();
  const [id, setId] = useState("");
  const game = games?.find((g) => g.id === id);
  return (
    <div className="space-y-4">
      <PageHeader
        title={compare ? "Porównanie strategii" : "Symulator trafień"}
        description={
          compare
            ? "Porównaj losowanie z całej puli z losowaniem liczb głównych powyżej 31 na tej samej próbie."
            : "Sprawdź, ile liczb z losowych zestawów wystąpiło w historycznych wynikach."
        }
      />
      {isError && <p role="alert">Nie udało się pobrać gier.</p>}
      <div className="flex flex-wrap gap-2">
        {games?.map((g) => (
          <button
            key={g.id}
            aria-pressed={id === g.id}
            onClick={() => setId(g.id)}
            className="rounded bg-muted px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {g.name}
          </button>
        ))}
      </div>
      {game ? <Experiment key={id} game={game} compare={compare} /> : <p>Wybierz grę.</p>}
      <p className="text-sm text-muted-foreground">
        Symulacja edukacyjna dla osób pełnoletnich. Trafienia historyczne nie pozwalają przewidzieć kolejnych wyników.
        Gra wiąże się z ryzykiem utraty pieniędzy i uzależnienia.
      </p>
    </div>
  );
}
