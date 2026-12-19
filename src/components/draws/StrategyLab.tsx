import { LabWallet } from "./LabWallet";
import { RoundComparison } from "./RoundComparison";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useHasPermission } from "@/hooks/useHasPermission";
import { drawsRequest } from "@/features/domains/draws/request";
import { rank, simulate, type LabData } from "@/features/domains/draws/experiment";
import { decimal } from "@/features/domains/draws/personalReport";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { StrategyInsight } from "./PersonalAssistant";
const time = (v: string) => formatDrawDateTime(new Date(v));
type Ranking = ReturnType<typeof rank>;
export function StrategyLab({ gameId }: { gameId: string }) {
  const query = useQuery({
    queryKey: ["draws", "lab", gameId],
    queryFn: ({ signal }) => drawsRequest<LabData>("lab", { game_id: gameId }, signal),
    staleTime: 60000,
    refetchInterval: 300000,
  });
  if (query.isError)
    return (
      <p role="alert">
        Nie można pobrać wyników.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Ponów
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Przygotowuję eksperyment…</p>;
  return <Bench key={gameId} gameId={gameId} data={query.data} />;
}
function Bench({ data, gameId }: { data: LabData; gameId: string }) {
  const { config, history, live } = data;
  const [view, setView] = useState(0);
  const forward = view === 1;
  const [limit, setLimit] = useState(100);
  const [text, setText] = useState("");
  const [selected, select] = useState("Losowy");
  const { allowed } = useHasPermission("ai.runtime.invoke");
  const pending = live.find((r) => !r.draw);
  const rounds = useMemo(
    () => (view >= 2 ? [] : forward ? live.filter((r) => r.draw).slice(0, limit) : simulate(config, history, limit)),
    [view, forward, live, history, config, limit],
  );
  const ranking = useMemo(
    () =>
      rank(
        config,
        rounds,
        !forward && /^\s*\d+(?:[ ,;]+\d+)*\s*$/.test(text)
          ? text
              .trim()
              .split(/[ ,;]+/)
              .map(Number)
          : [],
      ),
    [config, rounds, text, forward],
  );
  const active = ranking.find((r) => r.name === selected) ?? ranking[0];
  const stats = ranking.map(({ name, size, checks, sets, mean, baseline, peak }) => ({
    name,
    size,
    checks,
    sets,
    mean: Number(mean.toFixed(2)),
    baseline: Number(baseline.toFixed(2)),
    peak,
  }));
  const mode = forward ? "live" : "history";
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Laboratorium strategii</h3>
          <p className="text-muted-foreground">
            Liczby główne · {config.size} z {config.pool} · bez stawek i wypłat
          </p>
        </div>
        {view !== 3 && (
          <label>
            Ostatnie rundy{" "}
            <select
              value={limit}
              className="rounded-md border bg-background p-2"
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              {[30, 100, 500].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
      </header>
      <div className="flex flex-wrap gap-2">
        {["Symulacja historyczna", "Kupony wirtualne", "Porównaj rundy", "Ranking i portfel"].map((label, i) => (
          <Button
            type="button"
            key={label}
            aria-pressed={view === i}
            variant={view === i ? "default" : "outline"}
            onClick={() => {
              setView(i);
              select("Losowy");
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {view === 3 ? (
        <LabWallet gameId={gameId} />
      ) : view === 2 ? (
        <RoundComparison data={data} limit={limit} />
      ) : (
        <>
          {forward ? (
            <div className="space-y-2 rounded-lg bg-muted p-3">
              <p>
                Po synchronizacji każda runda otrzymuje pierwszy dostępny, potwierdzony wynik późniejszy niż zapis.
                Kolejna runda powstaje po rozliczeniu poprzedniej. Przy kilku losowaniach między synchronizacjami próba
                obejmuje tylko jedno z nich.
              </p>
              {pending ? (
                <details>
                  <summary className="cursor-pointer font-medium">
                    Oczekująca runda · zapis {time(pending.saved)}
                  </summary>
                  {Object.entries(pending.picks).map(([name, numbers]) => (
                    <p key={name} className="mt-1">
                      {name} · {numbers.join(", ")}
                    </p>
                  ))}
                </details>
              ) : (
                <p>Brak oczekującej rundy. Sprawdź po synchronizacji wyników.</p>
              )}
            </div>
          ) : (
            <>
              <p>
                Dla każdego wyniku odtwarzamy zestawy z 30 wcześniejszych potwierdzonych losowań. Powtórzenie testu na
                tych samych danych daje ten sam wynik.
              </p>
              <label className="block">
                Własny stały zestaw do symulacji (opcjonalnie)
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={100}
                  className="mt-1 w-full rounded-md border bg-background p-2"
                  placeholder={`Wpisz ${config.size} różnych liczb od 1 do ${config.pool}`}
                />
              </label>
              {text.trim() && (
                <p role="status">
                  {ranking.some((r) => r.name === "Własny")
                    ? "Zestaw wybrano po fakcie. Jego wynik może być obciążony znajomością historii."
                    : `Podaj ${config.size} różnych liczb od 1 do ${config.pool}, oddzielonych spacjami lub przecinkami.`}
                </p>
              )}
            </>
          )}
          <details>
            <summary className="cursor-pointer font-medium">Jak powstają zestawy?</summary>
            <p className="mt-2">
              Losowy korzysta z całej puli. Najczęstsze i najrzadsze wybierają skrajne miejsca w rankingu częstości, a
              zrównoważony łączy oba końce. Pro sprawdza parzystość, sumę i ciągi liczb. Po 100 nieudanych próbach
              korzysta z zestawu losowego. Anti-popular losuje powyżej 31, jeśli wystarcza liczb. Remisy rozstrzyga
              powtarzalne losowanie.
            </p>
          </details>
          {active ? (
            <>
              <div className="grid gap-3 rounded-lg bg-muted p-3 sm:grid-cols-3">
                <div>
                  Rozliczone rundy<strong className="block text-xl">{active.checks}</strong>
                </div>
                <div>
                  Oczekiwana średnia losowa<strong className="block text-xl">{decimal(active.baseline)}</strong>
                </div>
                <div className="text-xs">
                  Od {time(active.results[active.checks - 1].date)}
                  <br />
                  do {time(active.results[0].date)}
                </div>
              </div>
              <h4 className="font-semibold">Ranking według średniej trafień</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-right tabular-nums">
                  <thead>
                    <tr>
                      <th className="text-left">Tryb</th>
                      <th>Średnia</th>
                      <th>Różnica¹</th>
                      <th>Maks.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((r) => (
                      <tr key={r.name} className={r === active ? "border-t bg-primary/10" : "border-t"}>
                        <td className="text-left">
                          <button
                            className="py-3 px-1 text-left underline underline-offset-4"
                            aria-pressed={r === active}
                            onClick={() => select(r.name)}
                          >
                            {r.name}
                          </button>
                        </td>
                        <td>{decimal(r.mean)}</td>
                        <td>{decimal(r.mean - r.baseline)}</td>
                        <td>{r.peak}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">
                ¹ Różnica względem oczekiwanej średniej losowej, a nie pojedynczej serii. Rozbieżności w tej próbie nie
                świadczą o przewadze. Historia nie przewiduje przyszłych losowań.
              </p>
              <Trend series={active} />
              {allowed && <StrategyInsight key={mode + JSON.stringify(stats)} stats={stats} experiment={mode} />}
            </>
          ) : (
            <p role="status">
              {forward
                ? "Pierwszy wynik pojawi się po rozliczeniu rundy."
                : "Do symulacji potrzebujemy co najmniej 31 potwierdzonych wyników."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function Trend({ series }: { series: Ranking[number] }) {
  const oldest = [...series.results].reverse();
  let sum = 0;
  const means = oldest.map((v, i) => (sum += v.hits) / (i + 1));
  const scale = Math.max(1, series.baseline, ...means) * 1.1;
  const y = (v: number) => 110 - (100 * v) / scale;
  const points = means.map((v, i) => `${(i * 500) / Math.max(1, means.length - 1)},${y(v)}`).join(" ");
  return (
    <div className="space-y-2">
      <h4 className="font-semibold">{series.name} · średnia narastająco</h4>
      <p className="text-xs text-muted-foreground">
        Wybierz tryb w rankingu. Linia przerywana oznacza średnią oczekiwaną.
      </p>
      <svg
        role="img"
        aria-label={`Średnia trafień od ${decimal(means[0])} do ${decimal(series.mean)}`}
        viewBox="0 0 510 122"
        className="w-full max-h-56 rounded-md bg-muted/50"
      >
        <g transform="translate(5 0)">
          <path d={`M0 ${y(series.baseline)}H500`} stroke="currentColor" strokeDasharray="5 5" opacity=".6" />
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-primary" />
          <circle
            cx={means.length === 1 ? 0 : 500}
            cy={y(series.mean)}
            r="4"
            fill="currentColor"
            className="text-primary"
          />
        </g>
      </svg>
      <div className="flex justify-between text-xs">
        <span>1 · {decimal(means[0])}</span>
        <span>
          {series.checks} · {decimal(series.mean)}
        </span>
      </div>
      <details>
        <summary className="cursor-pointer">Historia trafień · {series.name}</summary>
        <ol className="max-h-72 overflow-auto divide-y">
          {series.results.map((r, i) => (
            <li className="py-2" key={i}>
              {time(r.date)} · <strong>Trafienia {r.hits}</strong> · Średnia {decimal(means[means.length - 1 - i])}
              <br />
              {r.numbers.join(", ")}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
