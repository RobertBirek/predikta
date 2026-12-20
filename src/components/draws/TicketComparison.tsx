import { AllDraws } from "./TicketTools";
import { useMemo, useState } from "react";
import { ChartColumn, ChevronDown, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMPARISON_WINDOWS, useTicketComparison } from "@/features/domains/draws/hooks";
import { compareTickets, type Comparison } from "@/features/domains/draws/ticketComparison";
import { exportToCSV } from "@/features/domains/draws/exportCsv";
import { formatDrawDateTime } from "@/features/domains/draws/utils";

const percent = new Intl.NumberFormat("pl-PL", { style: "percent", maximumFractionDigits: 1 });
const PAGE_SIZE = 5;

function Rate({ score }: { score: Pick<Comparison, "checked" | "withHit"> }) {
  if (!score.checked) return <span className="text-muted-foreground">Brak porównań</span>;
  const rate = score.withHit / score.checked;
  return (
    <span className="block space-y-1.5 tabular-nums">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>
          {score.withHit} z {score.checked}
        </span>
        <strong className="font-mono text-primary">{percent.format(rate)}</strong>
      </span>
      <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: rate * 100 + "%" }} />
      </span>
    </span>
  );
}

function HitDistribution({ counts }: { counts: number[] }) {
  const max = Math.max(...counts);
  const horizontal = counts.length > 7 || max >= 10000;
  return (
    <>
      <dl className={horizontal ? "grid gap-1 font-mono" : "flex text-center font-mono"}>
        {counts.map((count, hits) => (
          <div
            key={hits}
            className={horizontal ? "flex items-center gap-3" : "flex flex-1 flex-col-reverse items-center gap-1"}
          >
            <dt className="w-8 rounded-md bg-muted py-1 text-center">
              <span className="sr-only">Trafienia główne </span>
              {hits}
            </dt>
            <dd
              className={
                horizontal
                  ? "flex flex-1 items-center gap-2"
                  : "flex h-24 w-full flex-col items-center justify-end gap-1"
              }
            >
              <span className={horizontal ? "order-last min-w-12 text-right text-xs" : "text-xs"}>
                <span className="sr-only">Liczba porównań </span>
                {count}
              </span>
              {horizontal ? (
                <span className="flex-1" aria-hidden>
                  <span
                    className={hits ? "block h-2 rounded-r bg-primary" : "block h-2 rounded-r bg-muted-foreground"}
                    style={{ width: (100 * count) / max + "%" }}
                  />
                </span>
              ) : (
                <span
                  aria-hidden
                  className={hits ? "w-4 rounded-t bg-primary" : "w-4 rounded-t bg-muted-foreground"}
                  style={{ height: count ? Math.max(2, (68 * count) / max) : 0 }}
                />
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">Długość słupka pokazuje, ile razy wystąpiła dana liczba trafień.</p>
    </>
  );
}

function Details({ group, limit, common }: { group: Comparison; limit: number; common: boolean }) {
  const timeline = group.timeline.filter((t) => t.checked).reverse();
  const [picked, setPicked] = useState<string[]>([]);
  const selected = group.rows.filter((row) => picked.includes(row.ticket.id));
  const [offset, setOffset] = useState(0);
  const start = Math.min(offset, Math.floor((group.rows.length - 1) / PAGE_SIZE) * PAGE_SIZE);
  return (
    <div className="min-w-0 space-y-4">
      <h3 className="font-display text-lg font-semibold">{group.name}</h3>
      {group.checked > 0 ? (
        <div className="space-y-2">
          <p className="font-medium">Rozkład trafień głównych</p>
          <HitDistribution counts={group.distribution} />
          <p className="pt-2 font-medium">Kupony z trafieniem głównym w kolejnych losowaniach</p>
          <div className="flex h-16 items-end gap-px border-b" aria-hidden>
            {timeline.map((t, i) => (
              <div
                key={i}
                className="flex-1 bg-primary"
                style={{ height: Math.max(2, (100 * t.hits) / t.checked) + "%", opacity: t.hits ? 1 : 0.25 }}
              />
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
            <span>{formatDrawDateTime(new Date(timeline[0].date))}</span>
            <span>{formatDrawDateTime(new Date(timeline[timeline.length - 1].date))}</span>
          </div>
          <details>
            <summary className="cursor-pointer">Dane wykresu</summary>
            <ul className="max-h-44 overflow-auto tabular-nums">
              {timeline.map((t, i) => (
                <li key={i}>
                  {formatDrawDateTime(new Date(t.date))} · {t.hits} z {t.checked} ({percent.format(t.hits / t.checked)})
                </li>
              ))}
            </ul>
          </details>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              exportToCSV(
                "trafienia.csv",
                [
                  "Gra",
                  "Zakres",
                  "Wspólny okres",
                  "Zapisano",
                  "Główne",
                  "Dodatkowe",
                  "Porównania",
                  "Z trafieniem głównym",
                  "Z dodatkowym",
                  "Maks. głównych",
                  "Pominięte",
                ],
                group.rows.map((r) => [
                  group.name,
                  String(limit),
                  common ? "tak" : "nie",
                  r.ticket.created_at,
                  r.ticket.main_numbers.join(" "),
                  r.ticket.special_numbers.join(" "),
                  String(r.checked),
                  String(r.withHit),
                  String(r.withSpecial),
                  r.checked ? String(r.best) : "",
                  String(r.skipped),
                ]),
              )
            }
          >
            Pobierz CSV dla grupy
          </Button>
          {group.special && (
            <p>
              Co najmniej jedna dodatkowa liczba trafiona w {group.withSpecial} z {group.checked} porównań.
            </p>
          )}
        </div>
      ) : (
        <p>Brak potwierdzonych wyników w tym okresie.</p>
      )}
      {group.skipped > 0 && (
        <p>Pominięte porównania z niepełnym lub weryfikowanym wynikiem liczbowym · {group.skipped}</p>
      )}
      <div>
        <h4 className="pb-2 font-semibold">Porównanie kuponów</h4>
        {selected.length > 0 && (
          <div className="mb-3 space-y-3 rounded-lg border p-3">
            <p>Pełna historia wybranych zestawów · do 4 kuponów</p>
            <p className="text-xs text-muted-foreground">
              Obejmuje również wcześniejsze losowania. Pomijamy wyniki w trakcie weryfikacji liczb.
            </p>
            {selected.map(({ ticket }) => (
              <div key={ticket.id}>
                <button
                  className="float-right underline"
                  onClick={() => setPicked((ids) => ids.filter((id) => id !== ticket.id))}
                >
                  Odłącz
                </button>
                <strong>
                  {ticket.main_numbers.join(" ")}
                  {ticket.special_numbers.length ? " + " + ticket.special_numbers.join(" ") : ""}
                </strong>
                <AllDraws id={ticket.id} />
              </div>
            ))}
          </div>
        )}
        <ul className="divide-y border-t">
          {group.rows.slice(start, start + PAGE_SIZE).map((row) => (
            <li
              key={row.ticket.id}
              className="grid items-center gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(9rem,35%)]"
            >
              <div className="space-y-1">
                <p className="font-mono font-semibold">
                  {row.ticket.main_numbers.join(" ")}
                  {group.special && <span className="text-primary"> + {row.ticket.special_numbers.join(" ")}</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  Zapisano {formatDrawDateTime(new Date(row.ticket.created_at))}
                </p>
                <label className="flex gap-2 items-center py-1">
                  <input
                    type="checkbox"
                    checked={picked.includes(row.ticket.id)}
                    disabled={selected.length >= 4 && !picked.includes(row.ticket.id)}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked
                          ? [...selected.map((r) => r.ticket.id), row.ticket.id]
                          : picked.filter((id) => id !== row.ticket.id),
                      )
                    }
                  />
                  Porównaj w pełnej historii
                </label>
                {row.checked > 0 && (
                  <p className="text-xs">
                    Maks. trafień głównych · {row.best}
                    {group.special && (
                      <>
                        {" "}
                        · Z dodatkowymi · {row.withSpecial} z {row.checked}
                      </>
                    )}
                  </p>
                )}
                {row.skipped > 0 && <p className="text-xs">Pominięto {row.skipped}</p>}
              </div>
              <Rate score={row} />
            </li>
          ))}
        </ul>
        {group.rows.length > PAGE_SIZE && (
          <nav aria-label="Strony porównania" className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="outline" disabled={!start} onClick={() => setOffset(start - PAGE_SIZE)}>
              Nowsze
            </Button>
            <span>
              {start + 1}–{Math.min(start + PAGE_SIZE, group.rows.length)} z {group.rows.length}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={start + PAGE_SIZE >= group.rows.length}
              onClick={() => setOffset(start + PAGE_SIZE)}
            >
              Starsze
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}

function Report({ owner }: { owner: string }) {
  const query = useTicketComparison(owner);
  const [limit, setLimit] = useState(50);
  const [common, setCommon] = useState(false);
  const [selected, setSelected] = useState("");
  const report = useMemo(
    () => query.data && compareTickets(query.data.tickets, query.data.games, limit, common),
    [query.data, limit, common],
  );
  if (query.isError)
    return (
      <p role="alert">
        Nie udało się porównać kuponów.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Spróbuj ponownie
        </button>
      </p>
    );
  if (!report) return <p role="status">Porównywanie kuponów…</p>;
  const active = report.groups.find((group) => group.id === selected) ?? report.groups[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex flex-wrap items-center gap-2">
          Losowania na grę
          <select
            className="min-h-10 rounded-md border bg-background px-2"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {COMPARISON_WINDOWS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-primary"
            checked={common}
            onChange={(e) => setCommon(e.target.checked)}
          />
          Wspólny okres od zapisu najnowszego kuponu w grupie
        </label>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 lg:ml-auto"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw aria-hidden className="size-4" />
          {query.isFetching ? "Odświeżanie…" : "Odśwież"}
        </Button>
      </div>
      <p className="text-muted-foreground">
        Każdy kupon porównujemy z ostatnimi losowaniami po jego zapisie. Procent oznacza udział porównań z co najmniej
        jedną trafioną liczbą główną. Historia nie przewiduje kolejnych wyników.
      </p>
      {report.invalid > 0 && <p>Kupony niezgodne z obecnymi zasadami gry pominięto ({report.invalid}).</p>}
      {active ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(14rem,30%)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3 lg:hidden">
            <label className="block space-y-1">
              <span className="font-medium">Gra i liczba kuponów</span>
              <select
                value={active.id}
                onChange={(e) => setSelected(e.target.value)}
                className="block min-h-10 w-full rounded-md border bg-background px-2"
              >
                {report.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} ({group.rows.length})
                  </option>
                ))}
              </select>
            </label>
            <Rate score={active} />
          </div>
          <div className="hidden gap-1.5 lg:grid">
            {report.groups.map((group) => (
              <button
                key={group.id}
                aria-pressed={group === active}
                className="space-y-2 rounded-lg border p-3 text-left hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5"
                onClick={() => setSelected(group.id)}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="font-semibold">{group.name}</span>
                  <span className="text-xs text-muted-foreground">Kupony · {group.rows.length}</span>
                </span>
                <Rate score={group} />
              </button>
            ))}
          </div>
          <Details key={active.id} group={active} limit={limit} common={common} />
        </div>
      ) : (
        <p>Brak kuponów do porównania.</p>
      )}
    </div>
  );
}

export function TicketComparison({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border bg-card text-sm">
      <h2>
        <button
          className="flex w-full items-center gap-2 p-4 text-left text-base font-semibold"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChartColumn aria-hidden className="size-5 shrink-0 text-primary" /> Statystyki trafień
          <ChevronDown aria-hidden className={open ? "ml-auto size-5 rotate-180" : "ml-auto size-5"} />
        </button>
      </h2>
      {open && (
        <div className="px-4 pb-4">
          <Report owner={owner} />
        </div>
      )}
    </section>
  );
}
