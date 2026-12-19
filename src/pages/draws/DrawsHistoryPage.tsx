import { useState, type FormEvent } from "react";
import { Calendar, Search, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { GameChoice } from "@/components/draws/DrawScope";
import { HistoryResult } from "@/components/draws/HistoryResult";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { warsawMidnight } from "@/features/domains/draws/calendar";
import {
  useCreateDrawAiExplanation,
  useDrawAiConsent,
  useDrawGames,
  useDrawResults,
} from "@/features/domains/draws/hooks";
import type { DrawResult } from "@/features/domains/draws/types";
import { useDrawFilters } from "@/features/domains/draws/useDrawFilters";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { useHasPermission } from "@/hooks/useHasPermission";

const pageSize = 20;

function ExplainResult({ result }: { result: DrawResult }) {
  const navigate = useNavigate();
  const { consent, setConsent } = useDrawAiConsent();
  const createExplanation = useCreateDrawAiExplanation();
  const handleExplain = async () => {
    if (!consent || createExplanation.isPending) return;
    try {
      await createExplanation.mutateAsync({ kind: "result", source_id: result.id, consent_given: consent });
      toast.success("Dodano wyjaśnienie AI");
      navigate(`/draws/ai?game_id=${result.game_id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się wygenerować wyjaśnienia AI");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <label className="flex flex-1 items-start gap-2 text-sm text-muted-foreground">
        <Checkbox className="mt-0.5" checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
        Zgadzam się na wysłanie tego wyniku do dostawcy AI w celu uzyskania wyjaśnienia. W razie błędu dane mogą trafić także do zapasowego dostawcy AI.
      </label>
      <Button
        variant="outline"
        type="button"
        onClick={handleExplain}
        disabled={!consent || createExplanation.isPending}
      >
        <Sparkles aria-hidden />
        {createExplanation.isPending ? "Generowanie…" : "Wyjaśnij AI"}
      </Button>
    </div>
  );
}

function validDay(day: string) {
  if (!day) return true;
  return (
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}

function filterError(draw: string, from: string, to: string) {
  if (draw && (!/^[1-9]\d*$/.test(draw) || !Number.isSafeInteger(Number(draw))))
    return "Wpisz dodatni numer losowania, np. 5064.";
  if (!validDay(from) || !validDay(to)) return "Wprowadź poprawne daty.";
  if (from && to && from > to) return "Data początkowa nie może być późniejsza niż końcowa.";
  return null;
}

function SearchForm({
  draw,
  from,
  to,
  onSearch,
}: {
  draw: string;
  from: string;
  to: string;
  onSearch: (filters: Record<string, string>) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const number = String(fields.get("draw")).trim().replace(/^#/, "");
    const start = String(fields.get("from"));
    const end = String(fields.get("to"));
    const error = filterError(number, start, end);
    setMessage(error);
    if (!error) onSearch({ draw: number, from: start, to: end });
  }

  return (
    <form role="search" aria-label="Wyszukiwanie losowań" onSubmit={search} onInput={() => setMessage(null)}>
      <div className="grid grid-cols-2 items-end gap-2 text-sm font-medium sm:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
          Numer losowania
          <Input type="search" name="draw" defaultValue={draw} placeholder="np. 5064" inputMode="numeric" />
        </label>
        <label className="grid min-w-0 gap-1">
          Data od
          <Input className="min-w-0 px-1.5 text-sm" name="from" type="date" defaultValue={from} />
        </label>
        <label className="grid min-w-0 gap-1">
          Data do
          <Input className="min-w-0 px-1.5 text-sm" name="to" type="date" defaultValue={to} />
        </label>
        <Button className="col-span-2 sm:col-span-1" type="submit">
          <Search aria-hidden />
          Szukaj
        </Button>
      </div>
      {message && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {message}
        </p>
      )}
    </form>
  );
}

export default function DrawsHistoryPage() {
  const games = useDrawGames();
  const { params, gameId, setGameId, update } = useDrawFilters();
  const { allowed, loading } = useHasPermission("ai.runtime.invoke");
  const draw = params.get("draw") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const page = Number(params.get("page") ?? 1);
  const selected = games.data?.find((g) => g.id === gameId);
  const error =
    filterError(draw, from, to) ??
    (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000
      ? "Nieprawidłowy numer strony."
      : gameId && games.data && !selected
        ? "Nie znaleziono wybranej gry."
        : null);

  // Jeden dodatkowy rekord rozstrzyga, czy jest następna strona, bez pełnego COUNT.
  const results = useDrawResults(
    gameId,
    pageSize + 1,
    error ? 0 : (page - 1) * pageSize,
    !error && from ? warsawMidnight(new Date(from)) : null,
    !error && to ? warsawMidnight(new Date(Date.parse(to) + 86400000)) : null,
    true,
    {
      enabled: !error && !games.isLoading && !games.isError,
      drawNumber: !error && draw ? Number(draw) : undefined,
      gameIds: draw && !gameId ? games.data?.map((g) => g.id) : undefined,
    },
  );
  const rows = results.data?.data ?? [];
  const reset = () => update({ game_id: null, draw: null, from: null, to: null });
  const hasFilters = !!(gameId || draw || from || to || page !== 1);
  const changePage = (next: number) => update({ page: next === 1 ? null : String(next) });
  return (
    <div className="space-y-4">
      <PageHeader
        title="Historia losowań"
        description="Wyszukaj losowanie po numerze lub dacie. Godziny podajemy według czasu w Polsce."
      />
      <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <label className="grid gap-1 text-sm font-medium sm:hidden">
          Gra
          <select
            className="h-10 rounded-md border bg-background px-2"
            value={gameId ?? ""}
            onChange={(e) => setGameId(e.target.value || null)}
          >
            <option value="">Wszystkie gry</option>
            {games.data?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Gra" className="hidden flex-wrap gap-2 sm:flex">
          <GameChoice active={!gameId} onClick={() => setGameId(null)}>
            Wszystkie
          </GameChoice>
          {games.data?.map((g) => (
            <GameChoice key={g.id} active={gameId === g.id} onClick={() => setGameId(g.id)}>
              {g.name}
            </GameChoice>
          ))}
        </div>
        <SearchForm key={JSON.stringify([draw, from, to])} draw={draw} from={from} to={to} onSearch={update} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold" aria-live="polite">
          {selected?.name ?? "Wszystkie gry"}
          {draw && !error ? ` · #${draw}` : ""}
          {page > 1 && !error ? ` · Strona ${page}` : ""}
        </h2>
        {hasFilters && (
          <Button variant="link" onClick={reset}>
            Wyczyść filtry
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : games.isError || results.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4">
          Nie udało się pobrać {games.isError ? "listy gier" : "wyników"}.
          <Button variant="outline" onClick={() => void (games.isError ? games : results).refetch()}>
            Spróbuj ponownie
          </Button>
        </div>
      ) : games.isLoading || results.isLoading ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Pobieranie wyników</span>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          {!rows.length ? (
            <EmptyState
              title="Brak wyników"
              description="Nie znaleziono losowań dla wybranych kryteriów."
              icon={<Calendar className="size-8" />}
            />
          ) : (
            <div className="space-y-2">
              {rows.slice(0, pageSize).map((r) => (
                <HistoryResult
                  key={r.id}
                  result={r}
                  game={games.data?.find((g) => g.id === r.game_id)}
                  gameName={
                    r.draw_games?.name ??
                    games.data?.find((g) => g.id === r.game_id)?.name ??
                    selected?.name ??
                    "Nieznana gra"
                  }
                >
                  {allowed && !loading && <ExplainResult result={r} />}
                </HistoryResult>
              ))}
            </div>
          )}
          {(page > 1 || rows.length > pageSize) && (
            <nav aria-label="Strony historii" className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" disabled={page === 1} onClick={() => changePage(page - 1)}>
                Poprzednia
              </Button>
              <Button variant="outline" disabled={rows.length <= pageSize} onClick={() => changePage(page + 1)}>
                Następna
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
