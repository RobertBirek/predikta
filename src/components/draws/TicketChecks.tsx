import { useState } from "react";
import { TicketAmount, TicketSummary } from "./TicketAmounts";
import { Link } from "react-router-dom";
import { ChevronDown, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTicketHistory, useSetTicketAlert } from "@/features/domains/draws/hooks";
import {
  afterSave,
  ticketMatch,
  validTicket,
  TICKET_HISTORY_SIZE,
  type TicketGame,
  type TicketDraw,
} from "@/features/domains/draws/ticketChecks";
import type { GeneratedSet } from "@/features/domains/draws/types";
import { formatDrawDateTime } from "@/features/domains/draws/utils";

function DrawLink({ draw }: { draw: TicketDraw }) {
  const params = new URLSearchParams({ game_id: draw.game_id, draw: String(draw.draw_system_id) });
  return (
    <Link
      className="inline-flex min-h-8 flex-wrap items-center gap-x-2 underline underline-offset-4"
      to={"/draws/history?" + params}
    >
      <span>#{draw.draw_system_id}</span>
      <time dateTime={draw.draw_date}>{formatDrawDateTime(new Date(draw.draw_date))}</time>
    </Link>
  );
}

function score(ticket: GeneratedSet, match: ReturnType<typeof ticketMatch>) {
  if (!match) return "Wynik w trakcie weryfikacji";
  const main = match.main.length + " z " + ticket.main_numbers.length;
  return ticket.special_numbers.length
    ? `Główne ${main} · Dodatkowe ${match.special.length} z ${ticket.special_numbers.length}`
    : `Trafienia ${main}`;
}

function Picks({ numbers, hits, label }: { numbers: number[]; hits: number[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1">
      {numbers.map((n, i) => {
        const hit = hits.includes(n);
        return (
          <li
            key={i}
            className={`inline-flex h-9 min-w-9 items-center justify-center gap-0.5 rounded-lg border px-1.5 font-mono font-medium tabular-nums ${hit ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}
          >
            {hit && (
              <>
                <Check className="size-3.5" aria-hidden />
                <span className="sr-only">Trafiono </span>
              </>
            )}
            {n}
          </li>
        );
      })}
    </ul>
  );
}

function EarlierDraws({ ticket, game, draws }: { ticket: GeneratedSet; game: TicketGame; draws: TicketDraw[] }) {
  // Po przejściu na starsze strony nowy wynik nie powinien przesuwać czytanej listy.
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [anchor, setAnchor] = useState<TicketDraw | null>(null);
  const pinned = !!anchor && (anchor.id !== draws[0].id || anchor.draw_date !== draws[0].draw_date);
  const fetchPage = page > 0 || pinned;
  const history = useTicketHistory(ticket, anchor ?? draws[0], page, open && fetchPage);
  const rows = fetchPage ? (history.data ?? []) : draws.slice(1);
  function resetHistory() {
    setPage(0);
    setAnchor(null);
  }
  const previous = rows.slice(0, TICKET_HISTORY_SIZE).filter((draw) => afterSave(ticket, draw));
  const failed = fetchPage && history.isError;
  const loading = fetchPage && history.isLoading;
  return (
    <div className="text-sm">
      <button
        type="button"
        className="flex min-h-10 items-center gap-1 font-medium"
        aria-expanded={open}
        onClick={() => {
          resetHistory();
          setOpen(!open);
        }}
      >
        Poprzednie losowania <ChevronDown aria-hidden className={open ? "size-4 rotate-180" : "size-4"} />
      </button>
      {open && (
        <div>
          {pinned && (
            <p className="my-2">
              Przeglądasz wyniki sprzed losowania #{anchor.draw_system_id}.{" "}
              <button type="button" className="underline" onClick={resetHistory}>
                Pokaż aktualną historię
              </button>
            </p>
          )}
          {failed ? (
            <p role="alert">
              Nie udało się pobrać historii.{" "}
              <button className="underline" onClick={() => void history.refetch()}>
                Spróbuj ponownie
              </button>
            </p>
          ) : loading ? (
            <p role="status">Ładowanie losowań…</p>
          ) : (
            <ul className="divide-y">
              {previous.map((draw) => (
                <li className="flex flex-wrap items-center justify-between gap-x-3 py-1" key={draw.id}>
                  <DrawLink draw={draw} />
                  <div className="flex flex-wrap gap-x-3">
                    <span className="tabular-nums">{score(ticket, ticketMatch(ticket, draw))}</span>
                    <TicketAmount ticket={ticket} game={game} draw={draw} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(page > 0 || rows.length > TICKET_HISTORY_SIZE) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
                Nowsze
              </Button>
              <span>Strona {page + 1}</span>
              <Button
                size="sm"
                variant="outline"
                disabled={failed || loading || rows.length <= TICKET_HISTORY_SIZE}
                onClick={() => {
                  setAnchor(anchor ?? draws[0]);
                  setPage(page + 1);
                }}
              >
                Starsze
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TicketAlert({ ticket, valid }: { ticket: GeneratedSet; valid: boolean }) {
  const alert = useSetTicketAlert();
  const minimum = ticket.notify_from ? (ticket.notify_min_hits ?? 0) : 0;
  if (!valid && !minimum) return null;
  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        Powiadomienia o trafieniach
        <select
          className="min-h-10 max-w-full rounded-md border bg-background px-2"
          disabled={alert.isPending}
          value={minimum}
          aria-describedby={"ticket-alert-" + ticket.id}
          onChange={(event) => alert.mutate({ id: ticket.id, minHits: Number(event.target.value) })}
        >
          <option value={0}>Wyłączone</option>
          {Array.from({ length: ticket.main_numbers.length }, (_, i) => (
            <option key={i} value={i + 1} disabled={!valid}>
              Minimum {i + 1} z {ticket.main_numbers.length} głównych
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-muted-foreground" id={"ticket-alert-" + ticket.id}>
        {minimum > 0 && <span className="font-medium">Kupon {ticket.id.slice(0, 8).toUpperCase()}. </span>}W dzwonku
        aplikacji, tylko dla kolejnych losowań. Jeden wpis dziennie z najlepszym wynikiem kuponu.
      </p>
      {alert.isPending && (
        <p role="status" className="text-sm">
          Zapisywanie…
        </p>
      )}
      {alert.isError && (
        <p role="alert" className="text-sm text-destructive">
          Nie udało się zmienić powiadomień. Spróbuj ponownie.
        </p>
      )}
    </div>
  );
}

export function TicketChecks({
  ticket,
  game,
  loading,
  failed,
}: {
  ticket: GeneratedSet;
  game?: TicketGame & { draw_results: TicketDraw[] };
  loading: boolean;
  failed: boolean;
}) {
  const valid = game && validTicket(ticket, game);
  const draws = valid ? game.draw_results.filter((draw) => afterSave(ticket, draw)) : [];
  const latest = draws[0];
  const match = latest && !failed ? ticketMatch(ticket, latest) : null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Picks numbers={ticket.main_numbers} hits={match?.main ?? []} label="Liczby główne" />
        {!!ticket.special_numbers.length && (
          <div className="flex items-center gap-2">
            <span aria-hidden>+</span>
            <Picks numbers={ticket.special_numbers} hits={match?.special ?? []} label="Liczby dodatkowe" />
          </div>
        )}
      </div>
      {!failed &&
        (loading ? (
          <p role="status">Sprawdzanie wyników…</p>
        ) : !game ? (
          <p>Brak danych o grze.</p>
        ) : !valid ? (
          <p>Nie można sprawdzić tego zestawu według obecnych zasad gry.</p>
        ) : !latest ? (
          <p className="text-sm text-muted-foreground">Czekamy na pierwszy wynik po zapisaniu kuponu.</p>
        ) : (
          <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="text-muted-foreground">Ostatnie losowanie</span>
                <DrawLink draw={latest} />
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <strong className="tabular-nums">{score(ticket, match)}</strong>
                <TicketAmount ticket={ticket} game={game} draw={latest} />
              </div>
            </div>
            <TicketSummary ticket={ticket} game={game} draws={draws} />
            {draws.length > 1 && <EarlierDraws ticket={ticket} game={game} draws={draws} />}
          </div>
        ))}
      <TicketAlert ticket={ticket} valid={!!valid} />
    </>
  );
}
