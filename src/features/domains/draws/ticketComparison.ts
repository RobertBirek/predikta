import {
  ticketMatch,
  validTicket,
  validTicketNumbers,
  type SavedTicket,
  type TicketDraw,
  type TicketGame,
} from "./ticketChecks";
import { ticketLimits } from "./utils";

type Game = TicketGame & { draw_results: TicketDraw[] };
type Score = { checked: number; withHit: number; withSpecial: number };
type Row = Score & { ticket: SavedTicket; best: number; skipped: number };
export type Comparison = Score & {
  id: string;
  name: string;
  rows: Row[];
  skipped: number;
  distribution: number[];
  timeline: { date: string; checked: number; hits: number }[];
  special: boolean;
};

export function validResult(game: TicketGame, draw: TicketDraw) {
  // W Keno i Multi Multi losuje się 20 liczb. Plus w Multi Multi jest jedną z nich.
  if (game.key === "multi_multi" || game.key === "keno") {
    const numbers = draw.main_numbers;
    return (
      numbers.length === 20 &&
      new Set(numbers).size === 20 &&
      numbers.every((n) => Number.isInteger(n) && n >= game.main_numbers_min && n <= game.main_numbers_max)
    );
  }
  return draw.main_numbers.length === game.main_numbers_count && validTicketNumbers(draw, game);
}

// Oba zbiory są uporządkowane od najnowszego. Każda para kupon–losowanie ma tę samą wagę.
export function compareTickets(tickets: SavedTicket[], games: Game[], limit: number, common: boolean) {
  const groups = new Map<string, Comparison>();
  let invalid = 0;
  const byGame = new Map(
    games.map((game) => [
      game.id,
      {
        game,
        draws: game.draw_results.slice(0, limit).map((draw) => ({ draw, valid: validResult(game, draw) })),
      },
    ]),
  );
  for (const ticket of tickets) {
    const source = byGame.get(ticket.game_id);
    if (!source || !validTicket(ticket, source.game)) {
      invalid++;
      continue;
    }
    const { game, draws } = source;
    const size = ticket.main_numbers.length;
    const id = game.id + "-" + size;
    let group = groups.get(id);
    if (!group) {
      const { min, max } = ticketLimits(game);
      group = {
        id,
        name: min === max ? game.name : game.name + " · " + size + " z " + game.main_numbers_max,
        rows: [],
        timeline: draws.map(({ draw }) => ({ date: draw.draw_date, checked: 0, hits: 0 })),
        distribution: Array(size + 1).fill(0),
        special: game.special_numbers_count > 0,
        checked: 0,
        withHit: 0,
        withSpecial: 0,
        skipped: 0,
      };
      groups.set(id, group);
    }
    const row: Row = { ticket, checked: 0, withHit: 0, withSpecial: 0, best: 0, skipped: 0 };
    group.rows.push(row);
    const start = Date.parse(common ? group.rows[0].ticket.created_at : ticket.created_at);
    for (const [index, { draw, valid }] of draws.entries()) {
      if (Date.parse(draw.draw_date) <= start) break;
      const match = valid ? ticketMatch(ticket, draw) : null;
      if (!match) {
        row.skipped++;
        continue;
      }
      const hits = match.main.length;
      group.timeline[index].checked++;
      if (hits) group.timeline[index].hits++;
      group.distribution[hits]++;
      row.checked++;
      if (hits) row.withHit++;
      if (match.special.length) row.withSpecial++;
      row.best = Math.max(row.best, hits);
    }
    group.checked += row.checked;
    group.withHit += row.withHit;
    group.withSpecial += row.withSpecial;
    group.skipped += row.skipped;
  }
  return { groups: [...groups.values()], invalid };
}
