import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useDrawFilters } from "@/features/domains/draws/useDrawFilters";
import { useMemo } from "react";
import { useDrawGames, useCheckDrawSet, useUserFavorites, useGeneratedSets } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Search } from "lucide-react";
type Ticket = {
  id: string;
  favorite: boolean;
  label: string;
  numbers: number[];
  special: number[];
  gameId: string;
  gameName: string;
};

function SetCard({ id, favorite, label, numbers, special, gameName }: Ticket) {
  const { data, isFetching, isError, refetch } = useCheckDrawSet(id, favorite);
  const date = (value: string | null) =>
    value && new Date(value).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" });
  return (
    <section className="rounded-xl border bg-card p-4 space-y-2">
      <h2 className="font-medium">
        {gameName} · {label}
      </h2>
      <div className="font-mono text-sm">
        {numbers.join(", ")}
        {special.length > 0 && " + " + special.join(", ")}
      </div>
      <button
        className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground"
        disabled={isFetching}
        onClick={() => void refetch()}
      >
        {isFetching ? "Sprawdzanie…" : data ? "Sprawdź ponownie" : "Sprawdź historię"}
      </button>
      <div aria-live="polite" className="text-sm space-y-1">
        {isError ? (
          <p role="alert">Nie udało się sprawdzić wyników. Spróbuj ponownie.</p>
        ) : (
          data &&
          (data.total === 0 ? (
            <p>Brak dostępnych wyników tej gry.</p>
          ) : (
            <>
              <p>
                Sprawdzono {data.total} losowań od {date(data.first)} do {date(data.last)}.
              </p>
              <p className="text-muted-foreground">Trafienia główne + dodatkowe</p>
              {Object.entries(data.counts)
                .sort(([a], [b]) => b.localeCompare(a, "pl", { numeric: true }))
                .map(([hits, count]) => (
                  <p key={hits}>
                    {hits} · {count} losowań
                  </p>
                ))}
            </>
          ))
        )}
      </div>
    </section>
  );
}

export default function DrawsCheckNumbersPage() {
  const { data: games } = useDrawGames();
  const { data: favorites, isLoading: loadingFav, isError: errorFav } = useUserFavorites();
  const { data: sets, isLoading: loadingSets, isError: errorSets } = useGeneratedSets(200);
  const { gameId, setGameId } = useDrawFilters();
  const isLoading = loadingFav || loadingSets;
  const items = useMemo(() => {
    const list: Ticket[] = [];
    for (const fav of favorites ?? []) {
      list.push({
        id: fav.id,
        favorite: true,
        special: fav.special_numbers ?? [],
        label: fav.label || `Ulubione #${fav.id.slice(0, 8)}`,
        numbers: fav.main_numbers,
        gameId: fav.game_id,
        gameName: fav.draw_games?.name ?? "—",
      });
    }
    for (const set of sets ?? []) {
      list.push({
        id: set.id,
        favorite: false,
        special: set.special_numbers ?? [],
        label: `${set.generation_mode} — ${new Date(set.created_at).toLocaleDateString("pl-PL")}`,
        numbers: set.main_numbers,
        gameId: set.game_id,
        gameName: games?.find((g) => g.id === set.game_id)?.name ?? "—",
      });
    }
    return list.filter((item) => !gameId || item.gameId === gameId);
  }, [favorites, sets, gameId, games]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sprawdź swoje liczby"
        description="Wybierz ulubiony zestaw lub jeden z 200 ostatnio zapisanych. Porównanie pomija wyniki z niezgodnym typem gry. Nie wyceniamy trafień."
      />

      <div className="flex gap-2 flex-wrap">
        <button
          aria-pressed={!gameId}
          onClick={() => setGameId(null)}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie gry
        </button>
        {games?.map((g: { id: string; name: string }) => (
          <button
            key={g.id}
            aria-pressed={gameId === g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {errorSets || errorFav ? (
        <p role="alert">Nie udało się pobrać zestawów.</p>
      ) : isLoading ? (
        <LoadingState title="Ładowanie wyników" />
      ) : !items.length ? (
        <EmptyState
          title="Brak zestawów"
          description="Zapisz zestaw w generatorze, aby porównać go z historycznymi wynikami."
          action={
            <Button asChild variant="outline">
              <Link to={gameId ? `/draws/generator?game_id=${encodeURIComponent(gameId)}` : "/draws/generator"}>
                Przejdź do generatora
              </Link>
            </Button>
          }
          icon={<Search className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <SetCard key={item.id} {...item} />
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
