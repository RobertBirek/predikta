import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { analyzeTrials, readRule, type Trial } from "@/features/domains/draws/lab";
import { exportToCSV } from "@/features/domains/draws/exportCsv";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { Button } from "@/components/ui/button";

type Snapshot = { label: string; summary: string };
const time = (s: string) => formatDrawDateTime(new Date(s));
function stored(key: string): Snapshot[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(items)
      ? items.filter((i) => typeof i?.label === "string" && typeof i?.summary === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}
function printReport(title: string, summary: string, headers: string[], rows: string[][]) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.opener = null;
  w.document.title = "Predikta · " + title;
  const heading = w.document.createElement("h1");
  heading.textContent = w.document.title;
  const p = w.document.createElement("p");
  p.textContent = summary + " · Historia nie przewiduje przyszłych wyników. 18+";
  const table = w.document.createElement("table");
  table.style.cssText = "width:100%;text-align:left;font:12px monospace";
  const header = table.createTHead().insertRow();
  for (const h of headers) header.insertCell().textContent = h;
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const val of row) tr.insertCell().textContent = val;
  }
  w.document.body.append(heading, p, table);
  w.print();
  return true;
}
export function LabBench({ gameId, name, max, rows }: { gameId: string; name: string; max: number; rows: Trial[] }) {
  const { user } = useAuth();
  const key = "draws:lab:" + user?.id + ":" + gameId;
  const [saved, setSaved] = useState(() => (user ? stored(key) : []));
  const [text, setText] = useState("");
  const [minimum, setMinimum] = useState(1);
  const [size, setSize] = useState(50);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const selected = readRule(text, max);
  const subset = rows.slice(0, size);
  const stats = analyzeTrials(subset, selected, minimum, max);
  function persist(next: Snapshot[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      setError("");
    } catch {
      setError("Nie udało się zapisać ustawień w tej przeglądarce.");
    }
  }
  const focus = stats?.line[index] ?? stats?.line[0];
  const label =
    name +
    " · " +
    selected.join(", ") +
    " · minimum " +
    minimum +
    " · " +
    time(subset.at(-1)!.date) +
    " – " +
    time(subset[0].date);
  const summary = stats
    ? `Próg osiągnięty w ${stats.passed} z ${subset.length} losowań. Wszystkie razem · ${stats.together}. Średnio ${stats.mean.toFixed(2)} trafienia. Średnia teoretyczna dla losowego zestawu · ${stats.baseline.toFixed(2)}.`
    : "";
  const headers = ["Gra", "Data (Warszawa)", "Zestaw", "Próg", "Trafienia", "Trafione liczby", "Spełniony próg"];
  const data =
    stats?.line.map((r) => [
      name,
      time(r.date),
      selected.join(" "),
      String(minimum),
      String(r.hits.length),
      r.hits.join(" "),
      r.hits.length >= minimum ? "Tak" : "Nie",
    ]) ?? [];
  const field = "block mt-1 border rounded-md bg-background p-2 w-full text-base";
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <h3 className="font-semibold text-base">Moja analiza · liczby główne</h3>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <label>
          Wybierz do 10 liczb z puli 1–{max}
          <input
            className={field}
            placeholder="np. 3, 7, 12"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMinimum(1);
              setIndex(0);
            }}
          />
        </label>
        <label>
          Minimum trafień
          <select
            className={field}
            disabled={!selected.length}
            value={minimum}
            onChange={(e) => setMinimum(Number(e.target.value))}
          >
            {Array.from({ length: selected.length || 1 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label>
          Ostatnie losowania
          <select
            className={field}
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setIndex(0);
            }}
          >
            {[20, 50, 100, 500].map((n) => (
              <option key={n} value={n}>
                do {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!stats && (
        <p>
          {text
            ? "Sprawdź zakres i usuń powtarzające się liczby."
            : "Wpisz liczby, aby sprawdzić, kiedy wystąpiły razem i jak często osiągnęły wybrany próg."}
        </p>
      )}
      {stats && focus && (
        <>
          <p>{summary}</p>
          <p>
            Najczęściej z całym zestawem ·{" "}
            {stats.partners.map((p) => p.n + " (" + p.count + " razy)").join(", ") || "brak wspólnych wystąpień"}
          </p>
          <div className="space-y-2 bg-muted/50 p-3 rounded-lg">
            <p className="font-medium">Oś czasu · od najstarszego losowania</p>
            <div className="flex items-end h-14" aria-hidden>
              {stats.line
                .map((r, i) => (
                  <div
                    key={i}
                    style={{ height: Math.max(8, (100 * r.hits.length) / selected.length) + "%" }}
                    className={
                      "flex-1 " +
                      (i === index
                        ? "bg-foreground"
                        : r.hits.length >= minimum
                          ? "bg-primary"
                          : "bg-muted-foreground/30")
                    }
                  />
                ))
                .reverse()}
            </div>
            <input
              className="w-full accent-primary"
              type="range"
              min={0}
              max={subset.length - 1}
              aria-label="Losowanie na osi czasu"
              value={subset.length - 1 - index}
              onChange={(e) => setIndex(subset.length - 1 - Number(e.target.value))}
            />
            <p aria-live="polite" className="font-mono">
              {time(focus.date)} · trafione liczby {focus.hits.join(", ") || "—"}
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {user && (
              <Button
                disabled={saved.some((s) => s.label === label && s.summary === summary) || saved.length >= 8}
                onClick={() => persist([{ label, summary }, ...saved])}
              >
                Zapisz analizę
              </Button>
            )}
            <Button variant="outline" onClick={() => exportToCSV("predikta-analiza.csv", headers, data)}>
              Pobierz CSV
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!printReport(label, summary, headers, data)) setError("Zezwól na otwarcie okna wydruku.");
              }}
            >
              Drukuj / zapisz PDF
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {user && (
        <p className="text-xs text-muted-foreground">
          Zapisane podsumowania na tym urządzeniu · {saved.length}/8. Porównuj próby o podobnej długości. Historyczne
          wyniki nie przewidują kolejnych losowań.
        </p>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        {saved.map((s, i) => (
          <article key={i} className="rounded border p-3 space-y-2">
            <strong>{s.label}</strong>
            <p>{s.summary}</p>
            <Button variant="outline" size="sm" onClick={() => persist(saved.filter((_, j) => i !== j))}>
              Usuń analizę {i + 1}
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
