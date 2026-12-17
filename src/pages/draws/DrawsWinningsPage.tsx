import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Trophy } from "lucide-react";
import {
  useDrawGameInfos,
  useDrawGames,
  useDrawHighestWins,
  useDrawJackpotSnapshots,
  useDrawResults,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawResult, DrawResultTier } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

function formatCurrency(amount: number | null, currency: string): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function isJackpotTier(tier: Pick<DrawResultTier, "tier_label" | "tier_code">) {
  const value = `${tier.tier_label} ${tier.tier_code}`.toLowerCase();
  return value.includes("jackpot") || tier.tier_code === "1" || value.includes("stopień 1");
}

function ResultTile({
  result,
  gameName,
}: {
  result: DrawResult & { draw_games?: { name: string } };
  gameName?: string;
}) {
  const tiers = (result.draw_result_tiers ?? []).filter((tier) => tier.prize_amount != null);
  const jackpotTiers = tiers.filter(isJackpotTier);

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-muted-foreground">
              {new Date(result.draw_date).toLocaleDateString("pl-PL")}
            </span>
            <span className="text-xs text-muted-foreground">#{result.draw_system_id}</span>
            {gameName || result.draw_games?.name ? (
              <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">
                {gameName || result.draw_games?.name}
              </span>
            ) : null}
          </div>
          <div className="font-mono text-sm">
            {result.main_numbers?.join(", ")}
            {result.special_numbers?.length ? (
              <span className="text-amber-600"> | {result.special_numbers.join(", ")}</span>
            ) : null}
          </div>
        </div>

        {jackpotTiers.length > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            <Trophy className="h-3 w-3" />
            Jackpot
          </span>
        ) : null}
      </div>

      {tiers.length > 0 ? (
        <div className="space-y-1.5 border-t pt-3">
          {tiers.map((tier) => (
            <div key={tier.id} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{tier.tier_label}</span>
              <div className="flex items-center gap-4">
                {tier.winners_count != null ? (
                  <span className="text-xs">{tier.winners_count.toLocaleString("pl-PL")} wygr.</span>
                ) : null}
                <span className="font-mono font-medium">{formatCurrency(tier.prize_amount, tier.currency)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="border-t pt-3 text-sm text-muted-foreground">Brak danych o wygranych dla tego losowania.</p>
      )}
    </div>
  );
}

export default function DrawsWinningsPage() {
  const { data: games } = useDrawGames();
  const { data: gameInfos } = useDrawGameInfos();
  const [searchParams] = useSearchParams();
  const [gameId, setGameId] = useState<string | null>(() => searchParams.get("game_id"));
  const { data: results, isLoading } = useDrawResults(gameId, 50, 0);
  const { data: jackpots } = useDrawJackpotSnapshots(gameId, 10);
  const { data: highestWins } = useDrawHighestWins(gameId, 10);

  const selectedGame = useMemo(() => games?.find((g: DrawGame) => g.id === gameId) ?? null, [games, gameId]);

  const filteredResults = useMemo(
    () =>
      (results?.data ?? []).filter((result) =>
        (result.draw_result_tiers ?? []).some((tier) => tier.prize_amount != null),
      ),
    [results],
  );

  const summary = useMemo(() => {
    const tiers = filteredResults
      .flatMap((result) => result.draw_result_tiers ?? [])
      .filter((tier) => tier.prize_amount != null);
    const jackpotTiers = tiers.filter(isJackpotTier);
    const complete =
      filteredResults.length > 0 &&
      filteredResults.length === results?.data.length &&
      filteredResults.every((result) =>
        result.draw_result_tiers?.every(
          (tier) => tier.winners_count != null && tier.prize_amount != null && tier.currency === "PLN",
        ),
      );
    const totalPrize = complete
      ? tiers.reduce((sum, tier) => sum + (tier.prize_amount ?? 0) * (tier.winners_count ?? 0), 0)
      : null;
    return { tiers, jackpotTiers, totalPrize };
  }, [filteredResults, results]);

  const latestJackpot = jackpots?.[0] ?? null;
  const topHighestWin = useMemo(() => {
    const wins = highestWins ?? [];
    return wins.reduce<(typeof wins)[number] | null>((best, current) => {
      if (!best) return current;
      return (current.amount_fixed ?? 0) > (best.amount_fixed ?? 0) ? current : best;
    }, null);
  }, [highestWins]);
  const selectedGameInfo = useMemo(
    () => gameInfos?.find((info) => info.game_id === gameId) ?? null,
    [gameId, gameInfos],
  );

  if (isLoading) return <LoadingState title="Ładowanie wygranych" />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Wygrane"
        description="Kwoty z maksymalnie 50 ostatnich wyników. Pomijamy niezweryfikowane progi."
      />

      <div className="flex gap-2 flex-wrap items-center">
        <button
          aria-pressed={!gameId}
          onClick={() => setGameId(null)}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie
        </button>
        {games?.map((game) => (
          <button
            key={game.id}
            aria-pressed={gameId === game.id}
            onClick={() => setGameId(game.id)}
            className={`px-3 py-1 rounded text-sm ${gameId === game.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {game.name}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Losowania z wygraną</div>
          <div className="mt-2 text-2xl font-semibold">{filteredResults.length}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Dostępne progi</div>
          <div className="mt-2 text-2xl font-semibold">{summary.tiers.length}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            Wypłaty według dostępnych progów
          </div>
          <div className="mt-2 text-2xl font-semibold">{formatCurrency(summary.totalPrize, "PLN")}</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Cena i losowania</div>
          <div className="mt-2 text-sm font-medium">{selectedGameInfo?.coupon_price_text ?? "Brak danych"}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {selectedGameInfo?.draws_label ?? "Brak opisu harmonogramu"}
          </div>
        </div>
        {selectedGame ? (
          <div className="rounded-xl border p-4">
            <div className="text-xs uppercase tracking-widest text-muted-foreground">Aktualna kumulacja</div>
            <div className="mt-2 text-2xl font-semibold">
              {formatCurrency(latestJackpot?.jackpot_value ?? null, "PLN")}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{selectedGame.name}</div>
          </div>
        ) : (
          <div className="rounded-xl border p-4">
            <div className="text-xs uppercase tracking-widest text-muted-foreground">Aktualna kumulacja</div>
            <div className="mt-2 text-sm text-muted-foreground">Wybierz grę, aby zobaczyć bieżącą kumulację.</div>
          </div>
        )}
        <div className="rounded-xl border p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Najwyższa wygrana</div>
          <div className="mt-2 text-2xl font-semibold">
            {formatCurrency(topHighestWin?.amount_fixed ?? null, "PLN")}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">{topHighestWin?.place ?? "Brak lokalizacji"}</div>
        </div>
      </div>

      {!selectedGame && !filteredResults.length ? (
        <EmptyState
          title="Brak wygranych"
          description="Nie znaleziono wyników z nagrodami dla wybranych kryteriów."
          icon={<Trophy className="h-8 w-8" />}
        />
      ) : filteredResults.length === 0 ? (
        <EmptyState
          title="Brak wygranych"
          description={`Brak wyników z nagrodami dla gry ${selectedGame?.name ?? "wybranej"}.`}
          icon={<Trophy className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3">
          {filteredResults.map((result) => (
            <ResultTile
              key={result.id}
              result={result as DrawResult & { draw_games?: { name: string } }}
              gameName={selectedGame?.name}
            />
          ))}
        </div>
      )}
    </div>
  );
}
