import type { DrawGame, DrawResult, DrawResultTier, GeneratedSet } from "./types";
import { ticketLimits } from "./ticketLimits";

export type TicketGame = Pick<
  DrawGame,
  | "id"
  | "key"
  | "name"
  | "main_numbers_count"
  | "main_numbers_count_min"
  | "main_numbers_min"
  | "main_numbers_max"
  | "special_numbers_count"
  | "special_numbers_min"
  | "special_numbers_max"
>;
export type TicketDraw = Pick<
  DrawResult,
  "id" | "game_id" | "draw_date" | "draw_system_id" | "main_numbers" | "special_numbers" | "draw_result_reviews"
> & {
  draw_result_tiers?: Pick<DrawResultTier, "tier_code" | "prize_amount" | "currency">[];
};
export type SavedTicket = Pick<GeneratedSet, "id" | "game_id" | "created_at" | "main_numbers" | "special_numbers">;
export const TICKET_HISTORY_SIZE = 5;

function inRange(numbers: number[], min: number | null, max: number | null) {
  return (
    new Set(numbers).size === numbers.length &&
    numbers.every((n) => Number.isInteger(n) && min != null && max != null && n >= min && n <= max)
  );
}

export function validTicket(ticket: SavedTicket, game: TicketGame) {
  return Number.isFinite(Date.parse(ticket.created_at)) && validTicketNumbers(ticket, game);
}

export function validTicketNumbers(
  ticket: Pick<GeneratedSet, "game_id" | "main_numbers" | "special_numbers">,
  game: TicketGame,
) {
  const { min, max } = ticketLimits(game);
  return (
    ticket.game_id === game.id &&
    ticket.main_numbers.length >= min &&
    ticket.main_numbers.length <= max &&
    ticket.special_numbers.length === game.special_numbers_count &&
    inRange(ticket.main_numbers, game.main_numbers_min, game.main_numbers_max) &&
    inRange(ticket.special_numbers, game.special_numbers_min, game.special_numbers_max)
  );
}

export function afterSave(ticket: SavedTicket, draw: TicketDraw) {
  return ticket.game_id === draw.game_id && Date.parse(draw.draw_date) > Date.parse(ticket.created_at);
}

export function ticketMatch(ticket: SavedTicket, draw: TicketDraw) {
  if (!afterSave(ticket, draw) || (draw.draw_result_reviews && draw.draw_result_reviews.reason !== "tiers"))
    return null;
  return {
    main: ticket.main_numbers.filter((n) => draw.main_numbers.includes(n)),
    special: ticket.special_numbers.filter((n) => draw.special_numbers.includes(n)),
  };
}
