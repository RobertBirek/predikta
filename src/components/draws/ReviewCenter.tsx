import { useState } from "react";
import { Button } from "@/components/ui/button";
import { drawsRequest } from "@/features/domains/draws/request";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { ShieldCheck } from "lucide-react";

const decisions = { approve: "Zatwierdzono propozycję", reject: "Odrzucono propozycję", hold: "Do wyjaśnienia" };
type Choice = keyof typeof decisions;
type Report = {
  games: {
    key: string;
    name: string;
    latest: string | null;
    checked: number;
    invalid: number[] | null;
    stats: { total_draws: number; date_from: string; date_to: string } | null;
  }[];
  items: {
    id: string;
    game: string;
    key: string;
    number: number;
    date: string;
    main: number[];
    special: number[];
    reason: string;
    eligible: boolean;
    version: string;
    evidence: { apiDate: string; api: number[]; archive: number[]; second: boolean } | null;
  }[];
  history: {
    id: string;
    entity_id: string;
    created_at: string;
    details: { decision: Choice; game: string; version: string; number: number; before: number[]; after: number[] };
  }[];
};
function legacyPool(i: Report["items"][number]) {
  return (
    i.key === "mini_lotto" &&
    i.number >= 1 &&
    i.number <= 128 &&
    !!i.evidence &&
    i.main.length === 5 &&
    new Set(i.main).size === 5 &&
    i.main.every((n) => n >= 1 && n <= 49) &&
    i.main.every((n) => i.evidence!.archive.includes(n))
  );
}
const shortKeno = (i: Report["items"][number]) => i.key === "keno" && i.main.length !== 20;
const time = (s: string) => formatDrawDateTime(new Date(s));
const input = "rounded-md border bg-background px-2 py-2 text-sm max-w-full";
function Comparison({ name, numbers, other }: { name: string; numbers: number[]; other: number[] }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">{name}</p>
      <div className="flex flex-wrap gap-1">
        {numbers.map((n, i) =>
          other.includes(n) ? (
            <span key={i} className="font-mono py-1 px-1.5">
              {n}
            </span>
          ) : (
            <mark
              key={i}
              className="rounded border border-primary px-1.5 py-1 font-mono bg-primary/10 text-foreground font-bold underline"
            >
              {n}
            </mark>
          ),
        )}
      </div>
    </div>
  );
}

export function ReviewCenter() {
  const [report, setReport] = useState<Report>();
  const [filter, setFilter] = useState("all");
  const [game, setGame] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [choice, setChoice] = useState<Choice>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const items =
    report?.items.filter(
      (i) =>
        (!game || i.key === game) &&
        (!search || String(i.number) === search) &&
        (filter === "all" ||
          (filter === "legacy" && legacyPool(i)) ||
          (filter === "short" && shortKeno(i)) ||
          (filter === "eligible" && i.eligible) ||
          (filter === "open" && !report.history.some((h) => h.details.version === i.version)) ||
          (filter === "single" && i.key === "keno" && i.evidence && !i.evidence.second)),
    ) ?? [];
  const item = items.find((i) => i.id === selected) ?? items[0];
  const last = report?.history.find((h) => h.entity_id === item?.id);
  const evidence = item?.evidence;
  const reset = () => {
    setSelected("");
    setChoice(undefined);
    setMessage("");
  };
  async function load(decision?: Choice) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (decision && item) {
        await drawsRequest("reviews", {
          id: item.id,
          version: item.version,
          confirmed: true,
          decision,
          previous: last?.id ?? null,
        });
        setMessage(decisions[decision] + " · " + item.game + " #" + item.number + ". Wynik pozostał bez zmian.");
      }
      const data = await drawsRequest<Report>("reviews");
      setReport(data);
    } catch (e) {
      setReport(undefined);
      setError(e instanceof Error ? e.message : "Błąd odczytu danych.");
    } finally {
      setBusy(false);
      setChoice(undefined);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-semibold text-base">
          <ShieldCheck aria-hidden className="size-5 text-primary" />
          Centrum kontroli danych
        </h2>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void load()}>
          {busy ? "Sprawdzanie…" : report ? "Odśwież kontrolę" : "Sprawdź dane"}
        </Button>
      </div>
      <p className="text-muted-foreground">
        Historia gier, kontrola 100 ostatnich wyników na grę i porównanie zgłoszeń z archiwami. Wymaga uprawnienia do
        zarządzania losowaniami.
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <p role="status">
            Niepełne wyniki Keno · {report.items.filter(shortKeno).length} · Mini Lotto w dawnej puli ·{" "}
            {report.items.filter(legacyPool).length}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {report.games.map((g) => {
              const count = report.items.filter((i) => i.key === g.key).length;
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={game === g.key}
                  className="text-left space-y-1 rounded-lg border p-3 hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5"
                  onClick={() => {
                    reset();
                    setFilter("all");
                    setSearch("");
                    setGame(game === g.key ? "" : g.key);
                  }}
                >
                  <span className="flex flex-wrap justify-between gap-1">
                    <strong>{g.name}</strong>
                    <span className="tabular-nums">{count} zgłoszeń</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {g.stats
                      ? g.stats.total_draws.toLocaleString("pl-PL") +
                        " w statystykach · " +
                        time(g.stats.date_from) +
                        " – " +
                        time(g.stats.date_to)
                      : "Brak statystyk"}
                  </span>
                  <span className="block text-xs">Ostatni wynik · {g.latest ? time(g.latest) : "brak"}</span>
                  <span className="block text-xs">
                    {!g.invalid || !g.checked
                      ? "Brak próby do kontroli"
                      : g.invalid.length
                        ? "Poza regułami · #" + g.invalid.join(", #")
                        : "Zgodne z regułami · " + g.checked + " z " + g.checked}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              aria-label="Rodzaj zgłoszenia"
              className={input}
              value={filter}
              onChange={(e) => {
                reset();
                setFilter(e.target.value);
              }}
            >
              <option value="all">Wszystkie zgłoszenia</option>
              <option value="open">Bez decyzji</option>
              <option value="eligible">Dwa zgodne archiwa</option>
              <option value="legacy">Mini Lotto · dawna pula 5 z 49</option>
              <option value="short">Keno · niepełny wynik</option>
              <option value="single">Keno · jedno archiwum</option>
            </select>
            <input
              aria-label="Numer zgłoszonego losowania"
              inputMode="numeric"
              placeholder="Numer losowania"
              className={input}
              value={search}
              onChange={(e) => {
                reset();
                setSearch(e.target.value.trim());
              }}
            />
            <Button
              variant="ghost"
              onClick={() => {
                reset();
                setSearch("");
                setGame("");
                setFilter("all");
              }}
            >
              Wyczyść filtry
            </Button>
          </div>
          <p>
            Widoczne zgłoszenia · {items.length} z {report.items.length}
          </p>
          {item && (
            <div className="grid gap-4 lg:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)]">
              <div className="max-h-48 lg:max-h-96 overflow-auto space-y-1">
                {items.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    className="block w-full text-left px-3 py-2 rounded-md hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    aria-pressed={i === item}
                    onClick={() => {
                      reset();
                      setSelected(i.id);
                    }}
                  >
                    {i.game} #{i.number}
                  </button>
                ))}
              </div>
              <div className="space-y-3 min-w-0">
                <h3 className="font-semibold">
                  {item.game} #{item.number} · {time(item.date)}
                </h3>
                <p>
                  {item.reason === "tiers"
                    ? "Sprawdź progi wygranych."
                    : item.reason === "identity"
                      ? "Sprawdź przypisanie do gry."
                      : "Odstępstwo od obecnych reguł gry."}
                </p>
                {legacyPool(item) && (
                  <p className="rounded-lg bg-muted p-3">
                    Liczby są zgodne z dawną pulą 5 z 49 i archiwum MBNet. Według{" "}
                    <a
                      className="underline"
                      href="https://statyr.pl/mini-lotto/archiwum"
                      rel="noreferrer"
                      target="_blank"
                    >
                      historii Express Lotka
                    </a>{" "}
                    pula 5 z 42 obowiązuje od 1979 r. Zachowaj oryginalne liczby.{" "}
                    {Date.parse(item.date) !== Date.parse(evidence!.apiDate) ? "Godzina różni się od czasu w API." : ""}
                  </p>
                )}
                {shortKeno(item) && (
                  <p role="status">
                    Zapisano {item.main.length} z 20 liczb. Przed korektą potrzebne jest potwierdzenie źródłowe.
                  </p>
                )}
                <Comparison name="Wynik w bazie" numbers={item.main} other={evidence?.archive ?? item.main} />
                {!!item.special.length && <p>Dodatkowe · {item.special.join(" ")}</p>}
                {evidence ? (
                  <>
                    <Comparison
                      name={"LOTTO OpenAPI · " + time(evidence.apiDate)}
                      numbers={evidence.api}
                      other={evidence.archive}
                    />
                    <Comparison
                      name={item.key === "keno" ? (evidence.second ? "MultiPasko i MegaLotto" : "MultiPasko") : "MBNet"}
                      numbers={evidence.archive}
                      other={item.main}
                    />
                    <p className="text-xs text-muted-foreground">
                      Materiały z {shortKeno(item) ? "19" : "17"} grudnia 2026 r. Podkreślono różnice między zbiorami
                      liczb. Zgodność archiwów nie przesądza o poprawności.
                    </p>
                  </>
                ) : (
                  <p>Brak zgodnej migawki źródeł dla tej wersji wyniku.</p>
                )}
                {last?.details.version === item.version && (
                  <p>
                    Ostatnia decyzja · {decisions[last.details.decision]} · {time(last.created_at)}
                  </p>
                )}
                <p>
                  Zatwierdzenie zapisuje propozycję do osobnej korekty. Wynik pozostanie w weryfikacji. Zatwierdzić
                  można jedynie poprawny zestaw z dwóch zgodnych archiwów.
                </p>
                <div className="flex flex-wrap gap-2">
                  {(["approve", "hold", "reject"] as const).map((d) => (
                    <Button
                      key={d}
                      disabled={
                        busy ||
                        (d === "approve" && !item.eligible) ||
                        (last?.details.version === item.version && last.details.decision === d)
                      }
                      size="sm"
                      variant={d === "approve" ? "default" : "outline"}
                      onClick={() => setChoice(d)}
                    >
                      {d === "approve" ? "Zatwierdź propozycję" : d === "reject" ? "Odrzuć" : "Do wyjaśnienia"}
                    </Button>
                  ))}
                </div>
                {choice && (
                  <div className="rounded-lg border p-3 space-y-2">
                    <p>
                      Zapisać decyzję „{decisions[choice]}” dla {item.game} #{item.number} w dzienniku audytu?
                    </p>
                    <Button disabled={busy} onClick={() => void load(choice)}>
                      Potwierdź decyzję
                    </Button>
                    <Button disabled={busy} variant="ghost" onClick={() => setChoice(undefined)}>
                      Anuluj
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
          <details>
            <summary className="cursor-pointer font-medium">Historia decyzji ({report.history.length})</summary>
            <ul className="max-h-64 overflow-auto divide-y">
              {report.history.map((h) => (
                <li key={h.id} className="py-2">
                  {time(h.created_at)} · {h.details.game} #{h.details.number} · {decisions[h.details.decision]}
                  <p className="text-xs font-mono">
                    {h.details.before.join(" ")}
                    {h.details.after.length ? " → " + h.details.after.join(" ") : ""}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
