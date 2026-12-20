import { validTicketNumbers, type TicketGame } from "./ticketChecks";
import {
  generateAntiPopularPick,
  generateBalancedPick,
  generateNumbers,
  generateStatisticalPick,
  ticketLimits,
} from "./utils";
import { frequencyDistribution } from "./stats";

export type GeneratorMode = "random" | "hot" | "cold" | "balanced" | "anti-popular" | "pro";
export function needsHistory(mode: unknown) {
  return mode === "hot" || mode === "cold" || mode === "balanced";
}

export function generateTicket(game: TicketGame, mode: unknown, history: number[][]) {
  const { main_numbers_min: min, main_numbers_max: max } = game;
  const count = ticketLimits(game).max;
  let main: number[];
  switch (mode) {
    case "random":
      main = generateNumbers(count, min, max);
      break;
    case "anti-popular":
      main = generateAntiPopularPick(count, min, max);
      break;
    case "pro":
      main = generateBalancedPick(count, min, max);
      break;
    case "hot":
    case "cold":
    case "balanced": {
      if (!history.length) return null;
      const frequencies = frequencyDistribution(history, min, max).map(({ number, observed }) => ({
        number,
        count: observed,
      }));
      main = generateStatisticalPick(frequencies, count, mode);
      break;
    }
    default:
      return null;
  }
  const special =
    game.special_numbers_count && game.special_numbers_min != null && game.special_numbers_max != null
      ? generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max)
      : [];
  if (!validTicketNumbers({ game_id: game.id, main_numbers: main, special_numbers: special }, game)) return null;
  return { main, special };
}

export function validAmount(amount: unknown) {
  return typeof amount === "number" && amount >= 0 && amount < 1e10 && Number(amount.toFixed(2)) === amount;
}

export function journalSelection(
  game: TicketGame | undefined,
  main: string,
  special: string,
  cost: string,
  win: string,
) {
  if (!game || [cost, win].some((s) => s !== "" && !validAmount(Number(s)))) return null;
  const numbers = (s: string) =>
    s.trim() ? s.split(",").map((token) => (/^\d+$/.test(token.trim()) ? Number(token) : NaN)) : [];
  const ticket = { game_id: game.id, main_numbers: numbers(main), special_numbers: numbers(special) };
  return validTicketNumbers(ticket, game) ? ticket : null;
}
