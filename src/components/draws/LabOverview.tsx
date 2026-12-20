import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { drawsRequest } from "@/features/domains/draws/request";
import { warsawDate } from "@/features/domains/draws/calendar";
import { decimal } from "@/features/domains/draws/personalReport";
import { exportToCSV } from "@/features/domains/draws/exportCsv";
import { formatDrawDateTime } from "@/features/domains/draws/utils";

type Metric = { name: string; checks: number; hits: number; peak: number; baseline: number };
type Game = { id: string; name: string; rounds: number; last_draw: string | null; strategies: Metric[] };
type Report = { starts: string; ends: string; generated_at: string; games: Game[] };
type Analysis = {
  report_day: string;
  started_at: string;
  status: "ready" | "budget" | "running" | "failed";
  model: string | null;
  commentary: string | null;
};
type Reports = {
  analyses?: Analysis[] | null;
  daily: Report[];
  weekly: Report[];
  pending: { game_id: string; saved_at: string }[];
};

const periodName = (r: Report) => (r.starts === r.ends ? r.starts : `${r.starts} – ${r.ends}`);
const time = (s: string) => formatDrawDateTime(new Date(s));
const mean = (s: Metric) => s.hits / s.checks;
function exportReport(report: Report) {
  exportToCSV(
    `predikta-strategie-${report.starts}-${report.ends}.csv`,
    ["Od", "Do", "Gra", "Rundy", "Tryb", "Trafienia", "Średnia", "Oczekiwana średnia", "Maksimum"],
    report.games.flatMap((g) => {
      const common = [report.starts, report.ends, g.name, String(g.rounds)];
      return g.strategies.length
        ? g.strategies.map((s) => [
            ...common,
            s.name,
            String(s.hits),
            decimal(mean(s)),
            decimal(s.baseline),
            String(s.peak),
          ])
        : [[...common, "", "", "", "", ""]];
    }),
  );
}

export function LabOverview({ openGame }: { openGame: (id: string) => void }) {
  const [weekly, setWeekly] = useState(false);
  const [selected, setSelected] = useState("");
  const query = useQuery({
    queryKey: ["draws", "lab-reports"],
    queryFn: ({ signal }) => drawsRequest<Reports>("lab-reports", undefined, signal),
    refetchInterval: 60000,
    staleTime: 30000,
    retry: 1,
  });
  const list = (weekly ? query.data?.weekly : query.data?.daily) ?? [];
  const report = list.find((r) => r.starts === selected) ?? list[0];
  const pending = new Map(query.data?.pending.map((r) => [r.game_id, r.saved_at]));
  const today = warsawDate(new Date());
  if (!report)
    return query.isLoading ? (
      <p role="status">Ładowanie raportów…</p>
    ) : (
      <p role="alert">
        Raporty niedostępne.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Ponów
        </button>
      </p>
    );
  const games = report.games;
  const ongoing = report.starts <= today && today <= report.ends;
  const analysis = query.data?.analyses?.find((a) => a.report_day === (ongoing ? list[1]?.starts : report.starts));
  const rounds = games.reduce((sum, g) => sum + g.rounds, 0);
  const tickets = games.flatMap((g) => g.strategies).reduce((sum, s) => sum + s.checks, 0);
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Strategie we wszystkich grach</h2>
          <p className="text-xs text-muted-foreground">
            Kupony wirtualne · aktualizacja {time(report.generated_at)} · czas warszawski
          </p>
        </div>
        <div className="flex gap-2">
          {["Raport dzienny", "Raport tygodniowy"].map((label, i) => (
            <Button
              type="button"
              key={label}
              size="sm"
              variant={weekly === !!i ? "default" : "outline"}
              aria-pressed={weekly === !!i}
              onClick={() => {
                setWeekly(!!i);
                setSelected("");
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label>
          Okres{" "}
          <select
            className="max-w-full rounded-md border bg-background p-2"
            value={report.starts}
            onChange={(e) => setSelected(e.target.value)}
          >
            {list.map((r) => (
              <option key={r.starts} value={r.starts}>
                {periodName(r)}
              </option>
            ))}
          </select>
        </label>
        <span className="text-muted-foreground">{ongoing ? "Okres w toku" : "Okres zakończony"}</span>
        <Button variant="outline" type="button" size="sm" onClick={() => exportReport(report)}>
          Pobierz raport CSV
        </Button>
      </div>
      {(query.isError || (ongoing && Date.now() - Date.parse(report.generated_at) > 15 * 60000)) && (
        <p role="alert">
          Dane mogą być nieaktualne.{" "}
          <button className="underline" onClick={() => void query.refetch()}>
            Odśwież
          </button>
        </p>
      )}
      {!weekly && (
        <aside
          className="space-y-2 rounded-lg border-l-4 border-primary bg-muted/50 p-4"
          aria-label="Analiza dzienna AI"
        >
          <h3 className="font-semibold">Analiza dzienna AI {analysis && "· " + analysis.report_day}</h3>
          {query.data?.analyses === null ? (
            <p>Nie udało się odczytać analizy.</p>
          ) : analysis?.status === "ready" ? (
            <>
              <p className="whitespace-pre-line break-words leading-relaxed">{analysis.commentary}</p>
              <p className="text-xs text-muted-foreground">
                {analysis.model} · stan na {time(analysis.started_at)} · Komentarz AI może zawierać błędy. Wyniki
                historyczne nie przewidują przyszłych losowań.
              </p>
            </>
          ) : analysis?.status === "budget" ? (
            <p>Analizę pominięto z powodu limitu kosztów AI.</p>
          ) : analysis?.status === "running" ? (
            <p role="status">Trwa przygotowanie komentarza.</p>
          ) : analysis?.status === "failed" ? (
            <p>Nie udało się przygotować komentarza. Statystyki pozostają dostępne.</p>
          ) : (
            <p className="text-muted-foreground">
              {ongoing
                ? "Po 00:15 analizujemy zakończony dzień, jeśli są rozliczone rundy."
                : "Brak komentarza dla tego dnia."}
            </p>
          )}
        </aside>
      )}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          ["Gry z wynikami", `${games.filter((g) => g.rounds).length} / ${games.length}`],
          ["Rozliczone rundy", rounds],
          ["Sprawdzone kupony", tickets],
          ["Oczekujące teraz", pending.size],
        ].map(([label, n]) => (
          <div key={label} className="rounded-lg bg-muted p-3">
            <span className="text-xs">{label}</span>
            <strong className="block text-xl tabular-nums">{n}</strong>
          </div>
        ))}
      </div>
      <p className="text-muted-foreground">
        Liczymy rundy według daty losowania. W każdej grze pokazujemy najwyższą średnią trafień i wszystkie remisy. Gry
        różnią się zasadami, a krótka próba nie pozwala ocenić przewagi strategii.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {games.map((g) => {
          const saved = pending.get(g.id);
          const best = g.strategies[0];
          return (
            <article key={g.id} className="min-w-0 space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{g.name}</h3>
                <span className="rounded-full bg-muted px-2 py-1 text-xs">Rundy · {g.rounds}</span>
              </div>
              {best ? (
                <>
                  <p>
                    {g.strategies
                      .filter((s) => s.hits * best.checks === best.hits * s.checks)
                      .map((s) => s.name)
                      .join(" · ")}{" "}
                    <strong>({decimal(mean(best))})</strong>
                  </p>
                  <details>
                    <summary className="cursor-pointer text-primary">Wyniki trybów</summary>
                    <div className="overflow-auto">
                      <table className="w-full text-right text-xs tabular-nums">
                        <thead>
                          <tr>
                            <th className="py-2 text-left">Tryb</th>
                            <th>Średnia</th>
                            <th>Losowo</th>
                            <th>Maks.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.strategies.map((s) => (
                            <tr key={s.name} className="border-t">
                              <th className="py-2 text-left font-normal">{s.name}</th>
                              <td>{decimal(mean(s))}</td>
                              <td>{decimal(s.baseline)}</td>
                              <td>{s.peak}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      „Losowo” oznacza oczekiwaną średnią przy tej samej liczbie typów.
                    </p>
                  </details>
                </>
              ) : (
                <p className="text-muted-foreground">Brak rozliczonych rund w tym okresie.</p>
              )}
              <div className="space-y-1 text-xs text-muted-foreground">
                {g.last_draw && <p>Ostatni wynik w okresie · {time(g.last_draw)}</p>}
                {ongoing && <p>{saved ? `Oczekująca runda · zapis ${time(saved)}` : "Brak oczekującej rundy"}</p>}
              </div>
              <button
                type="button"
                onClick={() => openGame(g.id)}
                className="py-1 font-medium text-primary underline underline-offset-4"
                aria-label={`Otwórz laboratorium dla ${g.name}`}
              >
                Otwórz laboratorium →
              </button>
            </article>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Raporty obejmują do 14 dni i 8 tygodni historii. Bieżący i poprzedni okres odświeżamy co 5 minut. Wcześniejsze
        raporty pozostają w archiwum.
      </p>
    </section>
  );
}
