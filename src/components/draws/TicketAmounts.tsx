import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTicketSummary } from "@/features/domains/draws/hooks";
import { TICKET_HISTORY_SIZE, type TicketGame, type TicketDraw } from "@/features/domains/draws/ticketChecks";
import { hasPrizeTable, summarizePrizes, ticketPrize } from "@/features/domains/draws/ticketPrizes";
import type { GeneratedSet } from "@/features/domains/draws/types";

const pln = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
type Props = { ticket: GeneratedSet; game: TicketGame };

export function TicketAmount({ ticket, game, draw }: Props & { draw: TicketDraw }) {
  const prize = ticketPrize(ticket, game, draw);
  if (prize.status === "unsupported") return null;
  if (prize.status === "review")
    return draw.draw_result_reviews?.reason === "identity" ||
      draw.draw_result_reviews?.reason === "historical" ? null : (
      <span>Kwota w trakcie weryfikacji</span>
    );
  if (prize.status === "outside") return <span className="text-muted-foreground">Poza progami</span>;
  return (
    <span className="tabular-nums">
      Stopień {prize.tier} · {prize.status === "priced" ? <b>{pln.format(prize.cents / 100)}</b> : "Brak kwoty"}
    </span>
  );
}

function Summary({ ticket, game, draws }: Props & { draws: TicketDraw[] }) {
  const full = draws.length === TICKET_HISTORY_SIZE + 2;
  const query = useTicketSummary(ticket, game, draws, full);
  const summary = full ? query.data : summarizePrizes(ticket, game, draws);
  if (full && query.isError)
    return (
      <p role="alert">
        Nie udało się podsumować historii.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Spróbuj ponownie
        </button>
      </p>
    );
  if (!summary || (full && query.isFetching)) return <p role="status">Sumowanie wyników od zapisu…</p>;
  return (
    <div className="space-y-2 border-t py-3">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 tabular-nums">
        <div>
          <dt className="text-xs text-muted-foreground">Suma znanych kwot</dt>
          <dd className="font-semibold">
            {summary.unknown && !summary.priced ? "—" : pln.format(summary.cents / 100)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Losowania</dt>
          <dd>{summary.total}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Z kwotą</dt>
          <dd>{summary.priced}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Poza progami</dt>
          <dd>{summary.total - summary.unknown - summary.priced}</dd>
        </div>
      </dl>
      {summary.unknown > 0 && (
        <p>Suma jest niepełna. Liczba losowań bez rozstrzygnięcia lub kwoty w tabeli wynosi {summary.unknown}.</p>
      )}
      {full && (
        <button className="underline underline-offset-4" onClick={() => void query.refetch()}>
          Odśwież podsumowanie
        </button>
      )}
    </div>
  );
}

export function TicketSummary({ ticket, game, draws }: Props & { draws: TicketDraw[] }) {
  const [open, setOpen] = useState(false);
  if (!hasPrizeTable(game.key))
    return (
      <p className="py-1 text-xs text-muted-foreground">
        Brak kwoty dla tego wariantu gry. Pokazujemy tylko trafienia.
      </p>
    );
  return (
    <div>
      <button
        type="button"
        className="flex min-h-10 items-center gap-1 font-medium"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Podsumowanie od zapisu <ChevronDown aria-hidden className={open ? "size-4 rotate-180" : "size-4"} />
      </button>
      {open && <Summary ticket={ticket} game={game} draws={draws} />}
    </div>
  );
}
