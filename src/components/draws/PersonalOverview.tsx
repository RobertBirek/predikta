import { PlayerBudget } from "./PlayerWatch";
import { Link } from "react-router-dom";
import { useGeneratedSets, useTicketDraws, useUserJournal } from "@/features/domains/draws/hooks";
import { ticketMatch, validTicket } from "@/features/domains/draws/ticketChecks";
import { validResult } from "@/features/domains/draws/ticketComparison";
import { journalMonths } from "@/features/domains/draws/journalMonths";
import { warsawDate } from "@/features/domains/draws/calendar";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
const money = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });

export function PersonalOverview() {
  const journal = useUserJournal();
  const tickets = useGeneratedSets(10);
  const draws = useTicketDraws((tickets.data ?? []).map((t) => t.game_id));
  const { months, undated } = journalMonths(journal.data ?? [], warsawDate(new Date()));
  const month = months[months.length - 1];
  const recent = [...(journal.data ?? [])]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 3);
  const checks = (tickets.data ?? []).flatMap((ticket) => {
    const game = draws.data?.find((g) => g.id === ticket.game_id);
    if (!game || !validTicket(ticket, game)) return [];
    const draw = game.draw_results.find((d) => validResult(game, d) && ticketMatch(ticket, d));
    const match = draw && ticketMatch(ticket, draw);
    return [{ ticket, game, draw, match }];
  });
  const hits = checks
    .filter((c) => c.match && (c.match.main.length || c.match.special.length))
    .sort((a, b) => Date.parse(b.draw!.draw_date) - Date.parse(a.draw!.draw_date));
  return (
    <section className="rounded-xl border bg-card p-4 text-sm grid gap-5 md:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <h2 className="text-base font-semibold">Mój dziennik · {month.label}</h2>
        {journal.isError ? (
          <p role="alert">Nie udało się odczytać dziennika.</p>
        ) : !journal.data ? (
          <p>Ładowanie dziennika…</p>
        ) : (
          <>
            <dl className="flex flex-wrap gap-4 tabular-nums">
              {[
                ["Koszty", month.koszty],
                ["Wygrane", month.wygrane],
                ["Bilans", month.bilans],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt className="text-muted-foreground">{key}</dt>
                  <dd className="font-semibold">{money.format(Number(value))}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              Według daty gry, bez szkiców. Wpisy bez daty poza zestawieniem · {undated}
            </p>
            <PlayerBudget spent={month.koszty} month={month.label} />
            <h3 className="font-medium">Ostatnio dodane wpisy</h3>
            {recent.length ? (
              <ul>
                {recent.map((e) => (
                  <li key={e.id} className="flex gap-2 justify-between">
                    <span className="truncate">{e.title}</span>
                    <span className="shrink-0">{formatDrawDateTime(new Date(e.created_at))}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Brak wpisów.</p>
            )}
          </>
        )}
        <Link className="inline-block underline" to="/draws/plays">
          Otwórz dziennik
        </Link>
      </div>
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Ostatnie trafienia</h2>
        <p className="text-xs text-muted-foreground">
          Ostatnie potwierdzone losowanie po zapisie każdego z 10 najnowszych kuponów. Trafienie liczby nie oznacza
          wygranej.
        </p>
        {tickets.isError || draws.isError ? (
          <p role="alert">Nie udało się sprawdzić kuponów.</p>
        ) : tickets.isLoading || draws.isLoading ? (
          <p>Sprawdzanie…</p>
        ) : (
          <>
            {hits.length ? (
              <ul className="space-y-2">
                {hits.slice(0, 3).map(({ game, draw, match, ticket }) => (
                  <li key={ticket.id}>
                    <strong>
                      {game.name} #{draw!.draw_system_id}
                    </strong>{" "}
                    · {formatDrawDateTime(new Date(draw!.draw_date))}
                    <p className="font-mono">
                      Trafione liczby {match!.main.join(" ") || "—"}
                      {match!.special.length ? " + " + match!.special.join(" ") : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Brak potwierdzonych trafień.</p>
            )}
            <p>Kupony oczekujące na wynik · {checks.filter((c) => !c.match).length}</p>
            {(tickets.data?.length ?? 0) > checks.length && <p>Części zestawów nie można porównać.</p>}
          </>
        )}
        <Link className="inline-block underline" to="/draws/tickets">
          Moje kupony
        </Link>
      </div>
    </section>
  );
}
