import { useEffect, useRef, useState } from "react";
import { ScanLine } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useCreateJournalEntry, useDrawDay, useDrawGames } from "@/features/domains/draws/hooks";
import { validTicketNumbers, type TicketDraw, type TicketGame } from "@/features/domains/draws/ticketChecks";
import { validResult } from "@/features/domains/draws/ticketComparison";
import { moneyInCents, parseNumbers, scanGame, scanLines, ticketDate } from "@/features/domains/draws/photoTicket";
import { warsawDate, warsawMidnight } from "@/features/domains/draws/calendar";
import { formatDrawDateTime, ticketLimits } from "@/features/domains/draws/utils";
import type { UserDrawJournalEntry } from "@/features/domains/draws/types";

const field = "mt-1 block w-full min-w-0 rounded-md border bg-background px-3 py-2 text-base";
type Line = Pick<UserDrawJournalEntry, "game_id" | "main_numbers" | "special_numbers">;
function Match({ ticket, game, draw }: { ticket: Line; game: TicketGame; draw?: TicketDraw }) {
  if (!draw) return <p>Oczekuje na wynik.</p>;
  if (
    (draw.draw_result_reviews && draw.draw_result_reviews.reason !== "tiers") ||
    !validResult(game, draw) ||
    !validTicketNumbers(ticket, game)
  )
    return <p>Wynik lub zestaw wymaga weryfikacji.</p>;
  const main = ticket.main_numbers.filter((n) => draw.main_numbers.includes(n));
  const extra = ticket.special_numbers.filter((n) => draw.special_numbers.includes(n));
  return (
    <div className="space-y-1 text-sm">
      <Link className="underline" to={`/draws/history?game_id=${game.id}&draw=${draw.draw_system_id}`}>
        Losowanie #{draw.draw_system_id} · {formatDrawDateTime(new Date(draw.draw_date))}
      </Link>
      <p>
        Trafienia ·{" "}
        <strong>
          {main.length}
          {game.special_numbers_count ? " + " + extra.length : ""}
        </strong>{" "}
        {main.length ? "(" + main.join(", ") + ")" : ""} {extra.length ? "specjalne " + extra.join(", ") : ""}
      </p>
      <p className="text-xs text-muted-foreground">Porównanie liczb nie potwierdza wygranej.</p>
    </div>
  );
}
export function ScannedResult({
  entry,
  game,
  refId,
}: {
  entry: UserDrawJournalEntry;
  game: TicketGame;
  refId: string;
}) {
  const day = useDrawDay(game.id, warsawDate(new Date(entry.play_date!)));
  if (day.isError) return <p role="alert">Nie udało się sprawdzić wyniku.</p>;
  if (!day.data) return <p>Sprawdzanie…</p>;
  const draw =
    refId === "day" ? (day.data.length === 1 ? day.data[0] : undefined) : day.data.find((d) => d.id === refId);
  if (!draw && (refId !== "day" || day.data.length > 1)) return <p>Sprawdź numer losowania w historii.</p>;
  return <Match game={game} ticket={entry} draw={draw} />;
}

export function TicketScanner() {
  const location = useLocation();
  const [open, setOpen] = useState(location.hash === "#skaner");
  return (
    <section id="skaner" className="rounded-xl border bg-card text-sm">
      <button
        className="flex items-center gap-3 p-4 text-left w-full"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ScanLine className="text-primary shrink-0" />
        <span className="font-semibold">Odczytaj kupon ze zdjęcia</span>
        <span className="ml-auto text-xs">{open ? "Zwiń" : "Otwórz"}</span>
      </button>
      {open && <ScannerForm />}
    </section>
  );
}
function ScannerForm() {
  const games = useDrawGames();
  const catalog = games.data?.filter((g) => g.is_active) ?? [];
  const create = useCreateJournalEntry();
  const [text, setText] = useState("");
  const [gameId, setGame] = useState("");
  const [date, setDate] = useState("");
  const [id, setId] = useState("");
  const [main, setMain] = useState("");
  const [special, setSpecial] = useState("");
  const [cost, setCost] = useState("");
  const [checked, setChecked] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const game = catalog.find((g) => g.id === gameId);
  const lines = game ? scanLines(text, game) : [];
  const day = useDrawDay(gameId, date);
  const multiple =
    !!game && (["keno", "szybkie_600", "multi_multi", "kaskada"].includes(game.key) || (day.data?.length ?? 0) > 1);
  const selected = multiple ? day.data?.find((d) => d.id === id) : day.data?.[0];
  const stamp = JSON.stringify([gameId, date, selected?.id, main, special, cost]);
  const confirmed = checked === stamp;
  function setConfirmed(value: boolean) {
    setChecked(value ? stamp : "");
  }
  const ticket = { game_id: gameId, main_numbers: parseNumbers(main), special_numbers: parseNumbers(special) };
  const valid = !!game && validTicketNumbers(ticket, game) && (!special.trim() || !!ticket.special_numbers.length);
  const amount = cost.trim() ? moneyInCents(cost) : 0;
  const ready =
    valid && amount != null && date.length === 10 && !!day.data && !day.isError && (!multiple || !!selected);
  function choose(line?: Line) {
    setMain(line?.main_numbers.join(" ") ?? "");
    setSpecial(line?.special_numbers.join(" ") ?? "");
    setConfirmed(false);
    setSaved(false);
  }
  function changeGame(value: string, source: string) {
    setGame(value);
    setId("");
    const g = catalog.find((g) => g.id === value);
    choose(g ? scanLines(source, g)[0] : undefined);
  }
  async function load(file: File) {
    const c = new AbortController();
    operation.current = c;
    setText("");
    changeGame("", "");
    setCost("");
    setDate("");
    setMessage("");
    setBusy(true);
    const timeout = setTimeout(() => {
      c.abort();
      setBusy(false);
      setMessage("Przekroczono czas odczytu. Wpisz dane ręcznie.");
    }, 60000);
    try {
      const { readPhoto } = await import("@/features/domains/draws/readPhoto");
      const raw = await readPhoto(file, c.signal);
      if (c.signal.aborted) return;
      setText(raw);
      changeGame(scanGame(raw, catalog), raw);
      setDate(ticketDate(raw));
      setMessage("Porównaj grę, datę losowania i wszystkie liczby ze zdjęciem. Uzupełnij brakujące pola.");
    } catch {
      if (!c.signal.aborted) setMessage("Odczyt nie powiódł się. Wybierz wyraźniejsze zdjęcie lub wpisz dane ręcznie.");
    } finally {
      clearTimeout(timeout);
      if (!c.signal.aborted) setBusy(false);
    }
  }
  async function save() {
    if (!ready || !confirmed || !game || create.isPending || amount == null || saved) return;
    try {
      await create.mutateAsync({
        ...ticket,
        title: "Kupon · " + game.name,
        play_date: selected?.draw_date ?? warsawMidnight(new Date(date)),
        scan_draw: selected?.id ?? "day",
        status: "played",
        cost: cost.trim() ? amount / 100 : undefined,
      });
      setSaved(true);
      setConfirmed(false);
    } catch {
      setMessage("Zapis nie powiódł się. Sprawdź dane i spróbuj ponownie.");
    }
  }
  const limits = game && ticketLimits(game);
  return (
    <div className="space-y-3 px-4 pb-4">
      <p>
        Wybierz zdjęcie z nazwą gry, datą i liczbami. Zdjęcie i tekst odczytu zostają na urządzeniu. Zapisujesz jeden
        sprawdzony zestaw w prywatnym dzienniku.
      </p>
      <input
        aria-label="Zdjęcie kuponu"
        type="file"
        className="w-full min-w-0 file:rounded-md file:border file:bg-muted file:text-foreground file:p-2"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy || create.isPending || games.isLoading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void load(file);
        }}
      />
      <p className="text-xs text-muted-foreground">JPG, PNG lub WebP do 12 MB. Możesz też wpisać dane ręcznie.</p>
      <p role="status">{busy ? "Odczytywanie zdjęcia na urządzeniu…" : message}</p>
      {games.isError && <p role="alert">Nie udało się pobrać gier.</p>}
      <fieldset disabled={busy || create.isPending} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0">
            Gra
            <select className={field} value={gameId} onChange={(e) => changeGame(e.target.value, text)}>
              <option value="">Wybierz grę</option>
              {catalog.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0">
            Data losowania
            <input
              type="date"
              className={field}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setId("");
                setConfirmed(false);
                setSaved(false);
              }}
            />
          </label>
        </div>
        {multiple && (
          <label className="block">
            Losowanie z kuponu
            <select
              className={field}
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                setConfirmed(false);
                setSaved(false);
              }}
            >
              <option value="">Wybierz numer i godzinę</option>
              {day.data?.map((d) => (
                <option value={d.id} key={d.id}>
                  #{d.draw_system_id} · {formatDrawDateTime(new Date(d.draw_date))}
                </option>
              ))}
            </select>
          </label>
        )}
        {lines.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {lines.map((l, i) => (
              <Button variant="outline" key={i} onClick={() => choose(l)}>
                Zestaw {i + 1}
              </Button>
            ))}
          </div>
        )}
        <div className="rounded-lg border border-dashed bg-muted/40 p-3 space-y-3">
          <label className="block">
            Liczby główne{" "}
            {limits &&
              game &&
              `· ${limits.min === limits.max ? limits.max : limits.min + "–" + limits.max} z ${game.main_numbers_max}`}
            <input
              className={field + " font-mono"}
              value={main}
              onChange={(e) => {
                setMain(e.target.value);
                setConfirmed(false);
                setSaved(false);
              }}
            />
          </label>
          {!!game?.special_numbers_count && (
            <label className="block">
              Liczby specjalne · {game.special_numbers_count} z {game.special_numbers_max}
              <input
                className={field}
                value={special}
                onChange={(e) => {
                  setSpecial(e.target.value);
                  setConfirmed(false);
                  setSaved(false);
                }}
              />
            </label>
          )}
          {game && !valid && <p>Podaj właściwą liczbę różnych liczb w każdej puli. Oddziel je spacjami.</p>}
          {day.isError ? (
            <p role="alert">Nie udało się pobrać wyników.</p>
          ) : (
            game &&
            valid &&
            date &&
            day.data &&
            (multiple && !selected ? (
              <p>Przy kilku losowaniach dziennie wymagany jest opublikowany wynik i wybór godziny.</p>
            ) : (
              <Match ticket={ticket} game={game} draw={selected} />
            ))
          )}
        </div>
        <label className="block">
          Koszt zestawu w zł (opcjonalnie)
          <input
            className={field}
            inputMode="decimal"
            disabled={saved}
            value={cost}
            onChange={(e) => {
              setCost(e.target.value);
              setConfirmed(false);
            }}
          />
        </label>
        {amount == null && <p role="alert">Podaj kwotę z dokładnością do groszy.</p>}
        {saved ? (
          <p role="status">
            Zapisano.{" "}
            <Link className="underline" to="/draws/plays">
              Otwórz dziennik
            </Link>
          </p>
        ) : (
          <>
            <label className="flex items-start gap-2">
              <input
                className="mt-1"
                type="checkbox"
                checked={confirmed}
                disabled={!ready}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Sprawdziłem dane zestawu i datę losowania.
            </label>
            <Button disabled={!ready || !confirmed || create.isPending} onClick={save}>
              Zapisz w dzienniku
            </Button>
          </>
        )}
      </fieldset>
    </div>
  );
}
