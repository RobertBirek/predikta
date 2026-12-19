import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  useDrawGames,
  useFollowedGames,
  usePlayerUpdates,
  useToggleDrawSubscription,
} from "@/features/domains/draws/hooks";
import { moneyInCents } from "@/features/domains/draws/photoTicket";
import { validResult } from "@/features/domains/draws/ticketComparison";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { Button } from "@/components/ui/button";
const cash = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
type Budget = { spent?: number; month: string };
function load(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
export function SpendingReminder({ owner, spent, month }: Budget & { owner: string }) {
  const key = "draws:limit:" + owner;
  const [limit, setLimit] = useState(() => moneyInCents(load(key)));
  const [input, setInput] = useState(limit == null ? "" : String(limit / 100).replace(".", ","));
  const [error, setError] = useState("");
  const amount = spent == null ? null : Math.round(spent * 100);
  function save(value: number | null) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, (value / 100).toFixed(2));
      setLimit(value);
      setError("");
      if (value == null) setInput("");
    } catch {
      setError("Przeglądarka zablokowała zapis.");
    }
  }
  const parsed = moneyInCents(input);
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">Miesięczny limit wydatków</h3>
      {limit != null && amount != null && (
        <>
          <div className="flex flex-wrap justify-between gap-1 text-xs tabular-nums">
            <span>{month}</span>
            <strong>
              {cash.format(amount / 100)} z {cash.format(limit / 100)}
            </strong>
          </div>
          <progress
            aria-label="Wykorzystanie limitu"
            className="w-full h-2 accent-primary"
            value={Math.min(amount, limit || 1)}
            max={limit || 1}
          />
          <p role="status">
            {amount >= limit
              ? "Limit osiągnięty. Zrób przerwę."
              : amount >= limit * 0.8
                ? "Wydatki zbliżają się do limitu. Rozważ przerwę."
                : "Poniżej 80% limitu."}
          </p>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Przypomnienie na podstawie wpisanych kosztów. Działa w tej przeglądarce i nie blokuje zakupów.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          Limit w zł
          <input
            className="mt-1 block w-28 rounded-md border bg-background p-2 text-base"
            inputMode="decimal"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <Button variant="outline" disabled={parsed == null || parsed === limit} onClick={() => save(parsed)}>
          Zapisz limit
        </Button>
        {limit != null && (
          <Button variant="ghost" onClick={() => save(null)}>
            Usuń limit
          </Button>
        )}
      </div>
      {parsed == null && input && <p>Podaj kwotę z dokładnością do groszy.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function PlayerBudget(props: Budget) {
  const { user } = useAuth();
  return user ? <SpendingReminder key={user.id} owner={user.id} {...props} /> : null;
}
export function PlayerWatch() {
  const { user } = useAuth();
  return user ? <WatchList key={user.id} owner={user.id} /> : null;
}
export function WatchList({ owner }: { owner: string }) {
  const games = useDrawGames();
  const subscriptions = useFollowedGames(owner);
  const change = useToggleDrawSubscription();
  const followed = subscriptions.data?.filter((s) => s.notify_new_results || s.notify_jackpots) ?? [];
  const updates = usePlayerUpdates(followed.map((s) => s.game_id));
  const [seen, setSeen] = useState(new Set<string>());
  const rows = followed.flatMap((s) => {
    const game = games.data?.find((g) => g.id === s.game_id);
    const data = updates.data?.find((g) => g.id === s.game_id);
    if (!game || !data) return [];
    const draw = data.draw_results[0],
      pot = data.draw_jackpot_snapshots[0];
    const available =
      s.notify_new_results &&
      draw &&
      (!draw.draw_result_reviews || draw.draw_result_reviews.reason === "tiers") &&
      validResult(game, draw);
    const jackpot =
      s.notify_jackpots && pot?.jackpot_value && pot.next_draw_at && Date.parse(pot.next_draw_at) > Date.now()
        ? pot
        : null;
    const stamp = JSON.stringify([available ? draw.id : null, jackpot?.next_draw_at, jackpot?.jackpot_value]);
    const key = "draws:seen:" + owner + ":" + game.id;
    const fresh = (available || jackpot) && load(key) !== stamp && !seen.has(key + stamp);
    return [{ game, draw: available ? draw : null, jackpot, stamp, key, fresh }];
  });
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-base">Obserwowane gry</h2>
        <Link className="underline" to="/draws/tickets#skaner">
          Skanuj kupon
        </Link>
      </div>
      <p className="text-muted-foreground text-xs">
        Powiadomienia na pulpicie odświeżają się co minutę. Stan odczytu zapiszesz na tym urządzeniu.
      </p>
      {(subscriptions.isError || updates.isError || games.isError) && (
        <p role="alert">Nie udało się odczytać obserwowanych gier.</p>
      )}
      {updates.isLoading && <p>Sprawdzanie wyników…</p>}
      {rows.length > 0 && (
        <div className="divide-y" aria-live="polite">
          {rows.map(({ game, draw, jackpot, stamp, key, fresh }) => (
            <div key={game.id} className="flex flex-wrap justify-between gap-3 py-3 items-center">
              <div className="min-w-0 space-y-1">
                <strong>{game.name}</strong>
                {fresh && <span className="ml-2 bg-primary/10 text-primary text-xs px-2 py-1 rounded">Nowe</span>}
                {draw && (
                  <>
                    <Link
                      className="block text-xs underline"
                      to={`/draws/history?game_id=${game.id}&draw=${draw.draw_system_id}`}
                    >
                      #{draw.draw_system_id} · {formatDrawDateTime(new Date(draw.draw_date))}
                    </Link>
                    <p className="font-mono break-words">
                      {draw.main_numbers.join(" ")}
                      {draw.special_numbers.length ? " + " + draw.special_numbers.join(" ") : ""}
                    </p>
                  </>
                )}
                {jackpot && (
                  <p>
                    Kumulacja · {cash.format(jackpot.jackpot_value!)} ·{" "}
                    {formatDrawDateTime(new Date(jackpot.next_draw_at!))}
                  </p>
                )}
                {!draw && !jackpot && <p>Brak potwierdzonej aktualizacji.</p>}
              </div>
              {fresh && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    try {
                      localStorage.setItem(key, stamp);
                    } catch {
                      /* tylko sesja */
                    }
                    setSeen(new Set(seen).add(key + stamp));
                  }}
                >
                  Oznacz jako przeczytane
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <details>
        <summary className="cursor-pointer font-medium underline">Wybierz gry i powiadomienia</summary>
        <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {games.data
            ?.filter((g) => g.is_active)
            .map((g) => {
              const sub = subscriptions.data?.find((s) => s.game_id === g.id);
              return (
                <fieldset
                  key={g.id}
                  disabled={!subscriptions.data || change.isPending}
                  className="flex flex-wrap gap-3 py-2 border-b"
                >
                  <legend className="pt-2 font-semibold">{g.name}</legend>
                  {(["notify_new_results", "notify_jackpots"] as const).map((k) => (
                    <label key={k} className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={!!sub?.[k]}
                        onChange={(e) =>
                          change.mutate({
                            game_id: g.id,
                            notify_new_results: !!sub?.notify_new_results,
                            notify_jackpots: !!sub?.notify_jackpots,
                            [k]: e.target.checked,
                          })
                        }
                      />
                      {k === "notify_new_results" ? "Wyniki" : "Kumulacje"}
                    </label>
                  ))}
                </fieldset>
              );
            })}
        </div>
        {change.isError && <p role="alert">Nie udało się zapisać ustawień.</p>}
      </details>
    </section>
  );
}
