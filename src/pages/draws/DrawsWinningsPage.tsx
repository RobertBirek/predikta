import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { GameChoice } from "@/components/draws/DrawScope";
import {
  useDrawGameInfos,
  useDrawGames,
  useDrawHighestWins,
  useDrawJackpotSnapshots,
  useDrawResults,
  useLatestDrawPerGame,
} from "@/features/domains/draws/hooks";
import type { DrawResult } from "@/features/domains/draws/types";
import { useDrawFilters } from "@/features/domains/draws/useDrawFilters";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

function formatCurrency(amount: number | null, currency = "PLN"): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function summarize(results: DrawResult[]) {
  const tiers = results.flatMap((result) => result.draw_result_tiers ?? []);
  const withWins = results.filter((r) => r.draw_result_tiers?.some((t) => (t.winners_count ?? 0) > 0));
  const unknown = results.some(
    (r) => !r.draw_result_tiers?.length || r.draw_result_tiers.some((t) => t.winners_count == null),
  );
  const priced = results.filter(
    (r) =>
      r.draw_result_tiers?.length &&
      r.draw_result_tiers.every((t) => t.winners_count != null && t.prize_amount != null && t.currency === "PLN"),
  ).length;
  const cents = tiers.reduce((sum, t) => sum + Math.round((t.prize_amount ?? 0) * 100) * (t.winners_count ?? 0), 0);
  return {
    wins: unknown ? (withWins.length ? "Co najmniej " + withWins.length : "—") : withWins.length,
    count: tiers.length,
    priced,
    total: priced === results.length && Number.isSafeInteger(cents) ? cents / 100 : null,
  };
}

function ResultTile({ result }: { result: DrawResult }) {
  const [open, setOpen] = useState(false);
  const tiers = result.draw_result_tiers ?? [];
  const name = result.draw_games?.name;
  const draw = "#" + result.draw_system_id;
  const pending = result.draw_result_reviews;
  const lastTierWrite = tiers.reduce((latest, tier) => {
    const time = tier.updated_at ? Date.parse(tier.updated_at) : NaN;
    return time > latest ? time : latest;
  }, 0);
  const recordedAt = lastTierWrite || Date.parse(result.synced_at ?? "");
  const amounts = tiers.filter((t) => t.prize_amount != null);
  const count = tiers.every((t) => t.winners_count != null)
    ? tiers.reduce((sum, t) => sum + (t.winners_count ?? 0), 0)
    : null;
  const highest = amounts
    .filter((t) => (t.winners_count ?? 0) > 0 && t.currency === "PLN")
    .reduce<number | null>((max, t) => Math.max(max ?? 0, t.prize_amount ?? 0), null);
  const history = new URLSearchParams({ game_id: result.game_id, draw: String(result.draw_system_id) });

  return (
    <article className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h2 className="font-semibold">
          {name} <span className="text-sm font-normal text-muted-foreground">{draw}</span>
        </h2>
        <time className="text-xs text-muted-foreground" dateTime={result.draw_date}>
          {formatDrawDateTime(new Date(result.draw_date))}
        </time>
      </div>
      {pending ? (
        <p className="text-sm">
          {pending.reason === "tiers" ? "Progi w trakcie weryfikacji" : "Losowanie w trakcie weryfikacji"}
        </p>
      ) : !tiers.length ? (
        <p className="text-sm text-muted-foreground">Brak danych o progach wygranych</p>
      ) : (
        <div className="text-sm">
          {highest != null ? (
            <p>
              Najwyższa potwierdzona wygrana{" "}
              <strong className="block text-xl tabular-nums">{formatCurrency(highest)}</strong>
            </p>
          ) : count === 0 ? (
            <p>0 wygranych w dostępnych progach</p>
          ) : count != null ? (
            <p>
              Liczba wygranych w dostępnych progach{" "}
              <strong className="block text-xl tabular-nums">{count.toLocaleString("pl-PL")}</strong>
            </p>
          ) : (
            <p>Brak pełnych danych o liczbie wygranych</p>
          )}
          {amounts.length === 0 && <p className="text-muted-foreground">Brak danych o kwotach</p>}
          {amounts.length > 0 && amounts.length < tiers.length && <p>Brak kwot dla części progów</p>}
        </div>
      )}
      {Number.isFinite(recordedAt) && (
        <p className="text-xs text-muted-foreground">
          {lastTierWrite ? "Ostatni zapis progów" : "Wynik pobrano"}{" "}
          <time dateTime={new Date(recordedAt).toISOString()}>{formatDrawDateTime(new Date(recordedAt))}</time>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-t pt-1 text-sm">
        {tiers.length > 0 && (
          <button
            className="inline-flex min-h-10 items-center gap-1 font-medium"
            type="button"
            aria-label={`Progi wygranych ${name} ${draw}`}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            Progi ({tiers.length}) <ChevronDown aria-hidden className={open ? "size-4 rotate-180" : "size-4"} />
          </button>
        )}
        <Link
          className="inline-flex min-h-10 items-center underline underline-offset-4"
          to={"/draws/history?" + history}
          aria-label={`Historia losowania ${name} ${draw}`}
        >
          Historia losowania
        </Link>
      </div>
      {open && tiers.length > 0 && (
        <div className="space-y-2 text-sm">
          <p className="font-mono">
            {result.main_numbers.join(", ")}
            {!!result.special_numbers?.length && " + " + result.special_numbers.join(", ")}
          </p>
          <table className="w-full text-right tabular-nums">
            <caption className="sr-only">
              Progi wygranych {name} {draw}
            </caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="text-left">Próg</th>
                <th>Wygrane</th>
                <th>Kwota za jedną</th>
              </tr>
            </thead>
            <tbody>
              {[...tiers]
                .sort((a, b) => a.tier_code.localeCompare(b.tier_code, "pl", { numeric: true }))
                .map((tier) => (
                  <tr className="border-t" key={tier.id}>
                    <th scope="row" className="py-2 text-left font-normal">
                      {tier.tier_label}
                    </th>
                    <td>{tier.winners_count?.toLocaleString("pl-PL") ?? "—"}</td>
                    <td>{formatCurrency(tier.prize_amount, tier.currency)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {tiers.some((t) => t.winners_count == null || t.prize_amount == null) && <p>„—” oznacza brak danych.</p>}
        </div>
      )}
    </article>
  );
}

function GameInfo({ gameId }: { gameId: string }) {
  const infos = useDrawGameInfos();
  const snapshots = useDrawJackpotSnapshots(gameId, 1);
  const info = infos.data?.find((row) => row.game_id === gameId);
  const jackpot = snapshots.data?.[0];
  return (
    <>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Cena i losowania</dt>
        <dd className="mt-1 font-medium">
          {info?.coupon_price_text ?? (infos.isLoading ? "Ładowanie…" : "Brak danych")}
        </dd>
        <dd className="text-sm">{info?.draws_label}</dd>
      </div>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Ostatnia kumulacja</dt>
        <dd className="mt-1 text-lg font-semibold">{formatCurrency(jackpot?.jackpot_value ?? null)}</dd>
        {jackpot && <dd className="text-sm">{formatDrawDateTime(new Date(jackpot.snapshot_at))}</dd>}
      </div>
    </>
  );
}

function Summary({ results, gameId }: { results: DrawResult[]; gameId: string | null }) {
  const { data: wins } = useDrawHighestWins(gameId, 10);
  const best = wins?.reduce((top, win) => ((win.amount_fixed ?? 0) > (top.amount_fixed ?? 0) ? win : top), wins[0]);
  const summary = summarize(results);
  return (
    <dl className={`grid gap-3 sm:grid-cols-2 ${gameId ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Losowania z wygraną</dt>
        <dd className="mt-1 text-lg font-semibold">{summary.wins}</dd>
      </div>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Dostępne progi</dt>
        <dd className="mt-1 text-lg font-semibold">{summary.count}</dd>
      </div>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Wypłaty według dostępnych progów</dt>
        <dd className="mt-1 text-lg font-semibold">
          {summary.total == null ? "Niepełne dane" : formatCurrency(summary.total)}
        </dd>
        {summary.priced < results.length && (
          <dd className="text-sm">
            Pełne dane w PLN dla {summary.priced} z {results.length} losowań
          </dd>
        )}
      </div>
      <div className="rounded-xl border p-4">
        <dt className="text-sm text-muted-foreground">Najwyższa wygrana</dt>
        <dd className="mt-1 text-lg font-semibold">{formatCurrency(best?.amount_fixed ?? null)}</dd>
        {best && (
          <dd className="text-sm">
            <span>{best.place}</span>
            {best.win_date_utc && (
              <time dateTime={best.win_date_utc}>
                {best.place && " · "}
                {new Date(best.win_date_utc).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" })}
              </time>
            )}
          </dd>
        )}
      </div>
      {gameId && <GameInfo gameId={gameId} />}
    </dl>
  );
}

export default function DrawsWinningsPage() {
  const games = useDrawGames();
  const { gameId, setGameId } = useDrawFilters();
  const selected = games.data?.find((game) => game.id === gameId);
  const overview = useLatestDrawPerGame(!gameId);
  const history = useDrawResults(gameId, 50, 0, null, null, true, { enabled: !!selected });
  const query = gameId ? history : overview;
  const results = query.data?.data ?? [];
  const failed = games.isError ? games : query.isError ? query : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Wygrane"
        description={
          gameId
            ? "Do 50 ostatnich losowań wybranej gry. Godziny według czasu polskiego."
            : "Ostatnie losowanie każdej gry. Wybierz grę, aby sprawdzić do 50 losowań."
        }
      />
      <div className="flex flex-wrap gap-2">
        <GameChoice active={!gameId} onClick={() => setGameId(null)}>
          Wszystkie
        </GameChoice>
        {games.data?.map((game) => (
          <GameChoice key={game.id} active={game.id === gameId} onClick={() => setGameId(game.id)}>
            {game.name}
          </GameChoice>
        ))}
      </div>
      {failed ? (
        <div role="alert">
          Nie udało się pobrać danych.{" "}
          <button className="underline" onClick={() => void failed.refetch()}>
            Spróbuj ponownie
          </button>
        </div>
      ) : games.isLoading || query.isLoading ? (
        <LoadingState title="Ładowanie wygranych" />
      ) : gameId && !selected ? (
        <p role="status">Nie znaleziono wybranej gry. Wybierz inną grę z listy.</p>
      ) : !results.length ? (
        <p role="status">Brak losowań dla wybranego zakresu.</p>
      ) : (
        <>
          <Summary results={results} gameId={gameId} />
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {results.map((result) => (
              <ResultTile key={result.id} result={result} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
