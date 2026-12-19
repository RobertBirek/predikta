import {
  afterSave,
  ticketMatch,
  validTicket,
  validTicketNumbers,
  type TicketDraw,
  type TicketGame,
} from "./ticketChecks";
import type { SavedTicket } from "./ticketChecks";

// Kolejność stopni z tabel gier dla jednego zapisanego zestawu (stawka podstawowa).
// W Eurojackpot kolejność nie wynika z sumy trafionych liczb.
const lotto = ["6+0", "5+0", "4+0", "3+0"];
const ekstra = ["5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "2+0"];
const tiers = new Map([
  ["lotto", lotto],
  ["lotto_plus", lotto],
  ["mini_lotto", ["5+0", "4+0", "3+0"]],
  ["ekstra_pensja", ekstra],
  ["ekstra_premia", ekstra],
  ["kaskada", ["12+0", "11+0", "10+0", "9+0", "8+0"]],
  ["szybkie_600", [...lotto, "2+0"]],
  ["eurojackpot", ["5+2", "5+1", "5+0", "4+2", "4+1", "3+2", "4+0", "2+2", "3+1", "3+0", "1+2", "2+1"]],
]);

export function hasPrizeTable(key: string) {
  return tiers.has(key);
}

export type TicketPrize =
  | { status: "priced"; tier: number; cents: number }
  | { status: "missing"; tier: number }
  | { status: "outside" }
  | { status: "review" }
  | { status: "unsupported" };

export function ticketPrize(ticket: SavedTicket, game: TicketGame, draw: TicketDraw): TicketPrize {
  const table = tiers.get(game.key);
  if (!table) return { status: "unsupported" };
  const match = ticketMatch(ticket, draw);
  if (!match || !validTicket(ticket, game) || !validTicketNumbers(draw, game)) return { status: "review" };
  const tier = table.indexOf(`${match.main.length}+${match.special.length}`) + 1;
  if (!tier) return { status: "outside" };
  if (draw.draw_result_reviews) return { status: "review" };
  const rows = draw.draw_result_tiers?.filter((row) => row.tier_code === String(tier));
  const amount = rows?.length === 1 && rows[0].currency === "PLN" ? rows[0].prize_amount : null;
  // Przy braku zwycięzców źródło może zwrócić zero zamiast kwoty jednostkowej.
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return { status: "missing", tier };
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents / 100 !== amount) return { status: "missing", tier };
  return { status: "priced", tier, cents };
}

export function summarizePrizes(
  ticket: SavedTicket,
  game: TicketGame,
  draws: TicketDraw[],
  previous = { total: 0, priced: 0, unknown: 0, cents: 0 },
) {
  const summary = { ...previous };
  for (const draw of draws) {
    if (!afterSave(ticket, draw)) continue;
    const prize = ticketPrize(ticket, game, draw);
    summary.total++;
    if (prize.status === "priced") {
      summary.priced++;
      summary.cents += prize.cents;
      if (!Number.isSafeInteger(summary.cents)) throw new Error("Suma poza zakresem.");
    } else if (prize.status !== "outside") summary.unknown++;
  }
  return summary;
}
