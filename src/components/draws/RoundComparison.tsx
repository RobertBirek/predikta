import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { pairedRounds } from "@/features/domains/draws/pairedRounds";
import type { LabData } from "@/features/domains/draws/experiment";
import { decimal } from "@/features/domains/draws/personalReport";
import { exportToCSV } from "@/features/domains/draws/exportCsv";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
const time = (s: string) => formatDrawDateTime(new Date(s));
export function RoundComparison({ data, limit }: { data: LabData; limit: number }) {
  const { rows, checked, matched } = useMemo(() => pairedRounds(data, limit), [data, limit]);
  const [selected, select] = useState("Losowy");
  const current = rows.find((r) => r.name === selected) ?? rows[0];
  function download() {
    exportToCSV(
      "predikta-porownanie-rund.csv",
      [
        "Tryb",
        "Zapis (ISO)",
        "Losowanie (ISO)",
        "Wynik",
        "Kupon wirtualny",
        "Symulacja",
        "Trafienia kuponu",
        "Trafienia symulacji",
        "Zgodne zestawy",
      ],
      rows.flatMap((r) =>
        r.matches.map((m) => [
          r.name,
          m.saved,
          m.date,
          m.numbers.join(" "),
          m.actual.join(" "),
          m.replay.join(" "),
          String(m.a),
          String(m.b),
          m.identical ? "Tak" : "Nie",
        ]),
      ),
    );
  }
  return (
    <div className="space-y-4">
      <p>
        Porównujemy kupon zapisany przed losowaniem z zestawem odtworzonym dla tego samego wyniku z 30 wcześniejszych
        losowań. Zmiany w archiwum lub przerwy w synchronizacji mogą wpłynąć na dobór liczb.
      </p>
      {!checked ? (
        <p className="rounded-lg bg-muted p-3" role="status">
          Czekamy na pierwszą rozliczoną rundę. Stan zapisu sprawdzisz w zakładce „Kupony wirtualne”.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-3">
            <div>
              <strong>
                Wspólne losowania · {matched} z {checked}
              </strong>
              {current && (
                <p className="text-xs">
                  {time(current.matches[matched - 1].date)} – {time(current.matches[0].date)}
                </p>
              )}
            </div>
            {matched > 0 && (
              <Button type="button" variant="outline" onClick={download}>
                Pobierz CSV
              </Button>
            )}
          </div>
          {matched < checked && (
            <p>
              Pomijamy rundy bez pełnej historii, jednoznacznego dopasowania lub poprawnego zapisu. Symulacja obejmuje
              do 500 ostatnich losowań.
            </p>
          )}
          {current && (
            <>
              <h4 className="font-semibold">Średnia trafień w tych samych losowaniach</h4>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {rows.map((r) => (
                  <button
                    type="button"
                    key={r.name}
                    aria-pressed={current === r}
                    onClick={() => select(r.name)}
                    className="space-y-2 rounded-lg border p-3 text-left hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/5"
                  >
                    <span className="block font-semibold">{r.name}</span>
                    <span className="grid grid-cols-3 gap-1 text-xs tabular-nums">
                      {(
                        [
                          ["Kupon", r.actual],
                          ["Symulacja", r.replay],
                          ["Różnica", r.difference],
                        ] as const
                      ).map(([label, n]) => (
                        <span key={label}>
                          {label}
                          <strong className="block text-lg">
                            {n > 0 && label === "Różnica" ? "+" : ""}
                            {decimal(n)}
                          </strong>
                        </span>
                      ))}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Identyczne zestawy · {r.identical} z {matched}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Różnica to średnia kuponu minus średnia symulacji. Identyczne zestawy oznaczają zgodność liczb
                niezależnie od kolejności. Zgodność nie dowodzi przewagi ani nie przewiduje przyszłych wyników.
              </p>
              <h4 className="font-semibold">{current.name} · szczegóły rund</h4>
              <ol key={current.name} className="max-h-96 divide-y overflow-auto">
                {current.matches.map((m) => (
                  <li className="space-y-1 py-3" key={m.date}>
                    <p className="font-medium">
                      {time(m.date)} · {m.identical ? "Zgodne zestawy" : "Różne zestawy"}
                    </p>
                    <p className="text-xs text-muted-foreground">Zapis kuponu · {time(m.saved)}</p>
                    <p>Wylosowano · {m.numbers.join(", ")}</p>
                    <p>
                      Kupon · {m.actual.join(", ")} <strong>({m.a} traf.)</strong>
                    </p>
                    <p>
                      Symulacja · {m.replay.join(", ")} <strong>({m.b} traf.)</strong>
                    </p>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </div>
  );
}
