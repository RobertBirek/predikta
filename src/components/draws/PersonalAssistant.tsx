import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { drawsRequest } from "@/features/domains/draws/request";
import { strategySummary, decimal, personalAnswer, personalReport } from "@/features/domains/draws/personalReport";
import type { TicketGame } from "@/features/domains/draws/ticketChecks";
import type { Trial } from "@/features/domains/draws/lab";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";

type Props = { days: number; game: TicketGame; trials: Trial[] };
export function PersonalAssistant(props: Props) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <section className="space-y-3 rounded-xl border border-primary/25 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-base">Moje kupony i strategie</h3>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <LockKeyhole className="size-3 shrink-0" />
            Obliczenia w przeglądarce. Interpretacja DeepSeek wymaga osobnej zgody.
          </p>
        </div>
        <Button
          type="button"
          aria-expanded={open}
          variant={open ? "outline" : "default"}
          onClick={() => setOpen(!open)}
        >
          {open ? "Zamknij analizę" : "Sprawdź moje kupony"}
        </Button>
      </div>
      {open && <Results {...props} key={user.id} owner={user.id} />}
    </section>
  );
}
function Results({ owner, game, trials, days }: Props & { owner: string }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const query = useQuery({
    queryKey: ["draws", "generated_sets", "personal", owner, game.id],
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const { data, error, count } = await supabase
        .from("generated_sets")
        .select("id,game_id,main_numbers,special_numbers,created_at,generation_mode", { count: "exact" })
        .eq("user_id", owner)
        .eq("game_id", game.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100)
        .abortSignal(signal);
      if (error || !data) throw Error("Brak danych");
      return { tickets: data, total: count ?? data.length };
    },
  });
  const report = useMemo(() => personalReport(game, query.data?.tickets ?? [], trials), [game, query.data, trials]);
  if (query.isError)
    return (
      <p role="alert">
        Nie udało się pobrać kuponów.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Ponów
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Sprawdzam kupony…</p>;
  const { tickets, total } = query.data;
  if (!tickets.length)
    return (
      <p>
        Nie masz jeszcze zestawów dla tej gry.{" "}
        <Link className="underline" to={`/draws/generator?game_id=${game.id}`}>
          Zapisz zestaw w generatorze
        </Link>
        .
      </p>
    );
  const stats = strategySummary(report);
  return (
    <>
      <p className="text-muted-foreground">
        Sprawdzono {tickets.length} z {total} zestawów od najnowszego. Liczymy tylko liczby główne w losowaniach z
        raportu po zapisaniu zestawu. Każda para zestawu i losowania to jedno porównanie.
      </p>
      {report.invalid > 0 && <p>Pominięto niepoprawne zestawy · {report.invalid}</p>}
      {report.waiting > 0 && <p>Bez późniejszego wyniku w próbie · {report.waiting}</p>}
      {report.checks > 0 && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {report.stats.map((g) => (
              <div key={g.name + g.size} className="rounded-lg bg-muted/60 p-3 tabular-nums">
                <p className="font-semibold">
                  {g.name} · {g.size} liczb
                </p>
                <p className="text-xs text-muted-foreground">
                  Zestawy · {g.sets} · Porównania · {g.checks}
                </p>
                <dl className="mt-3 grid grid-cols-3 gap-1 text-xs">
                  {[
                    ["Średnia", g.mean],
                    ["Losowo", g.baseline],
                    ["Maksimum", g.peak],
                  ].map(([label, n]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd className="text-lg font-semibold">{decimal(Number(n))}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            „Losowo” to oczekiwana średnia przy takim samym rozmiarze zestawu. Tryb pochodzi z zapisu w generatorze.
            Kupony mogą obejmować różne losowania. Wyniki nie potwierdzają zakupu, wygranej ani przewagi strategii.
          </p>
          <StrategyInsight days={days} stats={stats} key={JSON.stringify(stats)} />
          <details>
            <summary className="cursor-pointer">Zobacz zestawy i trafienia ({report.rows.length})</summary>
            <ul className="max-h-64 overflow-auto divide-y">
              {report.rows.map((t) => (
                <li key={t.id} className="py-2">
                  <strong>{t.numbers.join(" · ")}</strong> · {t.name}
                  <p>
                    Zapisano {formatDrawDateTime(new Date(t.created))} · Porównania {t.checks}
                  </p>
                  <p>
                    Maksimum {t.best.matched.length} · {formatDrawDateTime(new Date(t.best.date))}{" "}
                    {t.best.matched.length > 0 && `· Trafione ${t.best.matched.join(", ")}`}
                  </p>
                </li>
              ))}
            </ul>
          </details>
          <div className="flex flex-wrap gap-2">
            {["Ile było trafień?", "Który zestaw miał najwięcej trafień?", "Porównaj strategie"].map((q) => (
              <button
                type="button"
                key={q}
                className="rounded-md border bg-background p-2 text-left hover:bg-muted"
                onClick={() => {
                  setQuestion(q);
                  setAsked(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setAsked(question.trim());
            }}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="min-w-0 flex-1 basis-52">
              Pytanie o moje kupony
              <input
                className="mt-1 w-full rounded-md border bg-background p-2"
                value={question}
                maxLength={300}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  setAsked("");
                }}
              />
            </label>
            <Button type="submit" disabled={!question.trim()}>
              Odpowiedz lokalnie
            </Button>
          </form>
          {asked && (
            <p role="status" className="rounded-lg bg-muted p-3 whitespace-pre-line">
              {personalAnswer(report, asked)}
            </p>
          )}
        </>
      )}
    </>
  );
}

export function StrategyInsight({
  stats,
  days,
  experiment,
}: {
  stats: ReturnType<typeof strategySummary>;
  days?: number;
  experiment?: "history" | "live";
}) {
  const [consent, setConsent] = useState(false);
  const [topic, setTopic] = useState("comparison");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  async function explain() {
    if (!consent || busy) return;
    setBusy(true);
    setError("");
    setAnswer("");
    setConsent(false);
    try {
      const result = await drawsRequest<{ answer: string }>("ai/strategies", {
        days,
        experiment,
        stats,
        topic,
        consent_given: true,
      });
      setAnswer(result.answer);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd połączenia.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <label className="block font-medium">
        Interpretacja DeepSeek
        <select
          className="mt-1 w-full rounded-md border bg-background p-2 font-normal"
          value={topic}
          disabled={busy}
          onChange={(e) => {
            setTopic(e.target.value);
            setConsent(false);
            setAnswer("");
            setError("");
          }}
        >
          <option value="comparison">Porównaj tryby generatora</option>
          <option value="baseline">Wyjaśnij różnicę względem losowania</option>
          <option value="sample">Oceń ograniczenia próby</option>
        </select>
      </label>
      <label className="flex items-start gap-2">
        <input
          className="mt-1"
          type="checkbox"
          checked={consent}
          disabled={busy}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          Zgadzam się na jednorazowe wysłanie do DeepSeek wybranego tematu,{" "}
          {experiment ? "rodzaju eksperymentu" : `długości okresu (${days} dni)`} i statystyk zbiorczych powyżej. Liczby
          z kuponów, daty zapisu i pytania lokalne pozostają w Predikcie.
        </span>
      </label>
      <Button type="button" disabled={!consent || busy} onClick={() => void explain()}>
        {busy ? "Czekam na DeepSeek…" : "Wyjaśnij statystyki"}
      </Button>
      {answer && (
        <p role="status" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {answer}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
