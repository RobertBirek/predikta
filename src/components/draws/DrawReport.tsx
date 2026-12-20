import { PersonalAssistant } from "./PersonalAssistant";
import type { TicketGame } from "@/features/domains/draws/ticketChecks";
import { LabBench } from "./LabBench";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { drawsRequest } from "@/features/domains/draws/request";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { localAnswer, type PeriodReport } from "@/features/domains/draws/localReport";

type Message = { question: string; answer: string; external: boolean };
const time = (s: string) => formatDrawDateTime(new Date(s));
export function DrawReport({ gameId, ai = false, game }: { gameId: string; ai?: boolean; game?: TicketGame }) {
  const [days, setDays] = useState(30);
  const [limit, setLimit] = useState(500);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h3 className="text-base font-semibold">Raport okresowy</h3>
        <label>
          Najnowsze losowania{" "}
          <select
            className="rounded border bg-background p-2"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {[50, 100, 200, 500].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Ostatnie dni{" "}
          <select
            className="rounded border bg-background p-2"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 30, 90].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
      </div>
      <ReportBody key={`${gameId}:${days}:${limit}`} limit={limit} days={days} gameId={gameId} ai={ai} game={game} />
    </section>
  );
}
function ReportBody({
  gameId,
  days,
  ai,
  game,
  limit,
}: {
  gameId: string;
  days: number;
  ai: boolean;
  game?: TicketGame;
  limit: number;
}) {
  const [report, setReport] = useState<PeriodReport>();
  const [enabled, setEnabled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setReport(undefined);
    setChat([]);
    setConsent(false);
    drawsRequest<{ report: PeriodReport; enabled: boolean }>(
      "report",
      { game_id: gameId, days, limit, check_model: ai },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setReport(result.report);
          setEnabled(result.enabled);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Nie udało się pobrać danych lub brakuje potwierdzonych wyników w tym okresie.");
      });
    return () => controller.abort();
  }, [gameId, days, ai, reload, limit]);
  if (!report)
    return error ? (
      <p role="alert">
        {error}{" "}
        <button className="underline" onClick={() => setReload((r) => r + 1)}>
          Ponów
        </button>
      </p>
    ) : (
      <p role="status">Przygotowywanie raportu…</p>
    );
  async function ask(external: boolean) {
    if (!report || busy || !question.trim() || (external && (!enabled || !consent))) return;
    if (external) setConsent(false);
    setBusy(true);
    setError("");
    try {
      const result = external
        ? await drawsRequest<{ answer: string; report: PeriodReport }>("ai/question", {
            game_id: gameId,
            days,
            limit,
            question: question.trim(),
            previous: chat
              .filter((m) => m.external)
              .slice(-3)
              .map((m) => m.question),
            consent_given: consent,
          })
        : { answer: localAnswer(report, question), report };
      setReport(result.report);
      setChat((history) => [...history.slice(-7), { question, answer: result.answer, external }]);
      setQuestion("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd odpowiedzi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        <strong>
          {report.name} · {report.total} losowań
        </strong>{" "}
        · {time(report.first)} – {time(report.last)}
      </p>
      <p className="text-muted-foreground">
        Liczby główne. W okresie zakwalifikowano {report.available} wyników. Limit próby: {limit} najnowszych. Poza
        limitem: {Math.max(0, report.available - limit)}. Odrzucone przy walidacji próby: {report.skipped}.
      </p>
      <p className="rounded-lg bg-muted p-3">{localAnswer(report, "Podsumowanie")}</p>
      {ai && game?.id === gameId && report.trials?.length ? (
        <PersonalAssistant days={days} game={game} trials={report.trials} />
      ) : null}
      {report.trials?.length ? (
        <LabBench gameId={gameId} name={report.name} max={report.counts.length} rows={report.trials} />
      ) : null}
      <details>
        <summary className="cursor-pointer">Częstotliwości i odstępy</summary>
        <div className="max-h-60 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                <th>Liczba</th>
                <th>Wystąpienia</th>
                <th>Losowania od wystąpienia</th>
              </tr>
            </thead>
            <tbody>
              {report.counts.map((c) => (
                <tr key={c.number}>
                  <td>{c.number}</td>
                  <td>{c.count}</td>
                  <td>{c.ago ?? "Brak w próbie"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-base">{ai ? "Asystent raportu" : "Pytania o raport"}</h3>
        {!!chat.length && (
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={() => {
              setChat([]);
              setQuestion("");
              setConsent(false);
            }}
          >
            Wyczyść rozmowę
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          "Porównaj starszą i nowszą połowę próby.",
          "Jak często 3 i 7 występowały razem?",
          "Które liczby były najrzadsze?",
          ...(ai && enabled ? ["Podsumuj próbę i wyjaśnij ograniczenia raportu."] : []),
        ].map((q) => (
          <button
            type="button"
            disabled={busy}
            key={q}
            className="border rounded-md p-2 text-left hover:bg-muted"
            onClick={() => setQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="space-y-2">
        {chat.map((m, i) => (
          <div className="border-l-2 border-primary pl-3 whitespace-pre-wrap [overflow-wrap:anywhere]" key={i}>
            <p className="font-medium">{m.question}</p>
            <p>
              {m.external ? "AI" : "Raport lokalny"} · {m.answer}
            </p>
          </div>
        ))}
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(false);
        }}
      >
        <label className="block">
          Pytanie o raport
          <input
            className="mt-1 w-full rounded-md border bg-background p-2"
            value={question}
            disabled={busy}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={400}
            placeholder="Jak często pojawiała się liczba 7?"
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Lokalnie sprawdzisz wskazane liczby oraz najczęstsze i najrzadsze wyniki. Historia nie przewiduje kolejnych
          losowań.
        </p>
        {ai &&
          (!enabled ? (
            <div className="space-y-2">
              <p>
                Brak aktywnego modelu czatu. Administrator może skonfigurować dostawcę i aktywować model w kategorii
                czatu w{" "}
                <a className="underline" href="/admin/settings/ai">
                  ustawieniach AI
                </a>
                .
              </p>
              <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>
                Sprawdź model ponownie
              </Button>
            </div>
          ) : (
            <label className="flex items-start gap-2">
              <input
                className="mt-1"
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              Zgadzam się na przekazanie dostawcy AI pytania, maksymalnie trzech poprzednich pytań do AI i statystyk gry
              w celu wyjaśnienia raportu. Zgoda dotyczy jednego wysłania. Limit wynosi 6 pytań na minutę. Nie wpisuj
              danych osobowych.
            </label>
          ))}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !question.trim()} variant="outline">
            Sprawdź lokalnie
          </Button>
          {ai && enabled && (
            <Button type="button" disabled={busy || !question.trim() || !consent} onClick={() => void ask(true)}>
              {busy ? "Czekam na odpowiedź…" : "Zapytaj AI"}
            </Button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
    </>
  );
}
