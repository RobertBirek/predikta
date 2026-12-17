import { useState, type KeyboardEvent } from "react";
import type { NumberFrequency } from "@/features/domains/draws/types";

export default function NumberHeatmap({
  frequencies,
  min,
  max,
  total,
  selection,
  onSelect,
}: {
  frequencies: NumberFrequency[];
  min: number;
  max: number;
  total: number;
  selection: string | null;
  onSelect: (numbers: number[]) => void;
}) {
  const counts = new Map(frequencies.map(({ number, count }) => [number, count]));
  const cells = Array.from({ length: max - min + 1 }, (_, i) => ({
    number: min + i,
    count: counts.get(min + i) ?? 0,
  }));
  const low = Math.min(...cells.map((cell) => cell.count));
  const high = Math.max(...cells.map((cell) => cell.count));
  const selected = [
    ...new Set(
      (selection ?? "")
        .split(",")
        .filter((n) => /^\d+$/.test(n))
        .map(Number)
        .filter((n) => n >= min && n <= max),
    ),
  ].slice(0, 2);
  const [focus, setFocus] = useState(selected[0] ?? min);

  function toggle(number: number) {
    onSelect(selected.includes(number) ? selected.filter((n) => n !== number) : [...selected.slice(-1), number]);
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, number: number) {
    const grid = event.currentTarget.closest("ol");
    if (!grid) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const next = new Map([
      ["ArrowRight", number + 1],
      ["ArrowLeft", number - 1],
      ["ArrowDown", number + columns],
      ["ArrowUp", number - columns],
      ["Home", min],
      ["End", max],
    ]).get(event.key);
    if (next == null) return;
    event.preventDefault();
    grid.children[next - min]?.querySelector("button")?.focus();
  }

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Mapa wystąpień</h3>
        <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
          {low}×
          {high !== low && (
            <>
              <span className="h-2 w-24 rounded-full bg-gradient-to-r from-primary/5 to-primary/40" />
              {high}×
            </>
          )}
        </span>
      </figcaption>
      <p className="text-sm text-muted-foreground" id="map-hint">
        Wybierz dwie liczby główne, aby porównać ich częstość. Kolejny wybór zastąpi pierwszą liczbę.
        <span className="sr-only"> Po mapie poruszaj się strzałkami. Spacja zmienia zaznaczenie.</span>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" aria-atomic="true" className="flex flex-wrap gap-2 text-sm tabular-nums">
          {selected.map((number) => {
            const count = counts.get(number) ?? 0;
            return (
              <div key={number} className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2">
                <strong className="font-display text-xl">
                  <span className="sr-only">Liczba </span>
                  {number}
                </strong>
                <span>
                  {count.toLocaleString("pl-PL")}×
                  {total > 0 && (
                    <span className="ml-2 font-semibold">
                      {(count / total).toLocaleString("pl-PL", { style: "percent", maximumFractionDigits: 2 })}
                    </span>
                  )}
                </span>
              </div>
            );
          })}
          {selected.length === 2 && (
            <p className="self-center">
              Różnica wystąpień{" "}
              {Math.abs((counts.get(selected[0]) ?? 0) - (counts.get(selected[1]) ?? 0)).toLocaleString("pl-PL")}
            </p>
          )}
        </div>
        {selected.length > 0 && (
          <button type="button" className="min-h-10 text-sm text-primary underline" onClick={() => onSelect([])}>
            Wyczyść wybór
          </button>
        )}
      </div>
      <ol
        aria-label="Mapa wystąpień"
        aria-describedby="map-hint"
        className="grid gap-1.5 tabular-nums"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(4rem, 1fr))" }}
      >
        {cells.map(({ number, count }) => (
          <li key={number}>
            <button
              type="button"
              aria-label={`Liczba ${number}, wystąpienia ${count}`}
              aria-pressed={selected.includes(number)}
              tabIndex={focus === number ? 0 : -1}
              onFocus={() => setFocus(number)}
              onClick={() => toggle(number)}
              onKeyDown={(event) => move(event, number)}
              className="relative isolate w-full rounded-lg border bg-card py-2 text-center hover:border-primary focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:ring-2 aria-pressed:ring-primary"
            >
              <span
                aria-hidden
                className="absolute inset-0 -z-10 rounded-lg bg-primary"
                style={{ opacity: 0.05 + (0.35 * (count - low)) / Math.max(high - low, 1) }}
              />
              <strong className="block text-lg">{number}</strong> <span className="block text-xs">{count}×</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Procent oznacza udział losowań z daną liczbą w wybranym okresie. Wyniki historyczne nie pozwalają przewidzieć
        kolejnego losowania.
      </p>
    </figure>
  );
}
