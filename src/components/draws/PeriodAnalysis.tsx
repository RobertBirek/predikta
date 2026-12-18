import { useMemo, useState } from "react";
import { comparePeriods } from "@/features/domains/draws/periods";
import { ticketLimits, formatDrawDateTime } from "@/features/domains/draws/utils";
import type { DrawGame } from "@/features/domains/draws/types";
type Draw = { main_numbers: number[]; draw_date?: string | null };
const date = (v?: string | null) => (v ? formatDrawDateTime(new Date(v)) : "—");
const range = (draws: Draw[]) => date(draws.at(-1)?.draw_date) + " – " + date(draws[0].draw_date);
const fmt = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
export function PeriodAnalysis({ game, rows }: { game: DrawGame; rows: Draw[] }) {
  const [width, setWidth] = useState(20);
  const [rule, setRule] = useState<"frequent" | "rare">("frequent");
  const [seed, setSeed] = useState(42);
  const [selected, select] = useState(game.main_numbers_min);
  const size = ticketLimits(game).max;
  const valid = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.main_numbers.length === (["multi_multi", "keno"].includes(game.key) ? 20 : game.main_numbers_count) &&
          new Set(r.main_numbers).size === r.main_numbers.length &&
          r.main_numbers.every((n) => Number.isInteger(n) && n >= game.main_numbers_min && n <= game.main_numbers_max),
      ),
    [game, rows],
  );
  const result = useMemo(
    () => comparePeriods(valid, game.main_numbers_min, game.main_numbers_max, size, width, rule, seed),
    [valid, game, size, width, rule, seed],
  );
  const active = result?.cells.find((c) => c.number === selected);
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold text-lg">Jak zmieniła się częstość liczb?</h3>
        <label>
          Losowania na okres{" "}
          <select
            className="rounded border bg-background p-2"
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-muted-foreground">
        Dwa kolejne okresy po {width} losowań. Dostępnych w próbce · {valid.length} z maks. 200. Pomijamy
        niepotwierdzone wyniki i nieprawidłowe zestawy główne.
      </p>
      {!result || !active ? (
        <p role="status">Za mało danych dla dwóch okresów. Wybierz krótszy zakres.</p>
      ) : (
        <>
          <p>
            Wcześniej · {range(result.older)}
            <br />
            Ostatnio · {range(result.recent)}
          </p>
          <p>Wybierz liczbę. Kolor pokazuje kierunek zmiany, a wartość pod liczbą różnicę w liczbie wystąpień.</p>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
            {result.cells.map((c) => (
              <button
                type="button"
                key={c.number}
                aria-pressed={c.number === selected}
                aria-label={`Liczba ${c.number}, wcześniej ${c.previous}, ostatnio ${c.count}`}
                onClick={() => select(c.number)}
                className={
                  "rounded-md py-2 font-mono border aria-pressed:ring-2 aria-pressed:ring-foreground " +
                  (c.delta > 0
                    ? "bg-primary/15 border-primary/30"
                    : c.delta < 0
                      ? "bg-amber-500/15 border-amber-500/40"
                      : "bg-muted")
                }
              >
                <strong className="block">{c.number}</strong>
                {c.delta > 0 ? "+" : ""}
                {c.delta}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="rounded-lg bg-muted p-3">
            <strong>Liczba {selected}</strong> · wcześniej {active.previous} z {width}, ostatnio {active.count} z{" "}
            {width}.{" "}
            {active.ago < 0
              ? "Nie wystąpiła w obu okresach."
              : "Losowania od ostatniego wystąpienia · " + active.ago + "."}
          </p>
          <div className="border-t pt-4 space-y-3">
            <h3 className="text-base font-semibold">Test historyczny na tych samych losowaniach</h3>
            <div className="flex flex-wrap gap-3 items-center">
              <label>
                Reguła{" "}
                <select
                  className="rounded border bg-background p-2"
                  value={rule}
                  onChange={(e) => setRule(e.target.value === "rare" ? "rare" : "frequent")}
                >
                  <option value="frequent">Najczęstsze</option>
                  <option value="rare">Najrzadsze</option>
                </select>
              </label>
              <button className="underline" onClick={() => setSeed((s) => s + 1)}>
                Powtórz losowo · ziarno {seed}
              </button>
            </div>
            <p>
              Dla każdego z {width} ostatnich losowań reguła używa tylko {width} poprzednich wyników. Porównujemy {size}{" "}
              liczb głównych z 100 losowymi zestawami tej samej wielkości. Przy remisie pierwszeństwo ma niższa liczba.
            </p>
            <dl className="grid sm:grid-cols-2 gap-3">
              {(["hits", "random"] as const).map((key) => (
                <div key={key} className="p-3 rounded-lg bg-muted">
                  <dt>{key === "hits" ? "Reguła" : "Losowe zestawy"} · średnia trafień</dt>
                  <dd className="text-2xl tabular-nums">
                    {fmt.format(result.trials.reduce((sum, r) => sum + r[key], 0) / width)}
                  </dd>
                </div>
              ))}
            </dl>
            <details>
              <summary className="cursor-pointer">Wyniki poszczególnych prób</summary>
              <table className="w-full text-left tabular-nums">
                <thead>
                  <tr>
                    <th>Losowanie</th>
                    <th>Reguła</th>
                    <th>Losowo, średnio</th>
                  </tr>
                </thead>
                <tbody>
                  {result.trials.map((r, i) => (
                    <tr key={i}>
                      <td>{date(r.date)}</td>
                      <td>{r.hits}</td>
                      <td>{fmt.format(r.random)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <p className="text-muted-foreground">
              Porównanie dotyczy historii. Nie wskazuje liczb na kolejne losowanie ani nie uwzględnia kwot wygranych.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
