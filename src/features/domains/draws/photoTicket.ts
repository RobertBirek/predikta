import { validTicketNumbers, type TicketGame } from "./ticketChecks";
import { ticketLimits } from "./utils";

export function ticketDate(text: string) {
  const dates = new Set<string>();
  for (const match of text.matchAll(/\b(\d{4}|\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{1,2})\b/g)) {
    const [, a, m, b] = match;
    const [y, d] = a.length === 4 ? [a, b] : [b, a];
    const day = (y.length === 2 ? "20" : "") + y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0");
    const date = new Date(day);
    if (Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day) dates.add(day);
  }
  return dates.size === 1 ? [...dates][0] : "";
}
export function parseNumbers(text: string) {
  return /^\s*\d{1,2}(?:[\s,;]+\d{1,2})*\s*$/.test(text)
    ? text
        .trim()
        .split(/[\s,;]+/)
        .map(Number)
    : [];
}
export function scanGame(text: string, games: TicketGame[]) {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const found = games.filter((g) => plain(text).includes(plain(g.name))).sort((a, b) => b.name.length - a.name.length);
  return found.length && found.every((g) => plain(found[0].name).includes(plain(g.name))) ? found[0].id : "";
}
export function scanLines(text: string, game: TicketGame) {
  const result: { main_numbers: number[]; special_numbers: number[]; game_id: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .trim()
      .replace(/^(?:[A-Z]|\d{1,2})[.):]\s*/i, "")
      .replace(/^[A-Z]\s+/i, "");
    if (!/^\d[0-9\s,;+|-]*$/.test(line) || /\d{3}|\d{1,2}-\d{1,2}-\d{1,2}/.test(line)) continue;
    const fields = line.split(/[+|]/);
    if (fields.length > 2 || (fields.length === 2 && !game.special_numbers_count)) continue;
    const main_numbers = parseNumbers(fields[0].replace(/-/g, " "));
    const special_numbers =
      fields.length === 2
        ? parseNumbers(fields[1])
        : main_numbers.splice(ticketLimits(game).max, game.special_numbers_count);
    const ticket = { main_numbers, special_numbers, game_id: game.id };
    if (validTicketNumbers(ticket, game)) result.push(ticket);
  }
  return result;
}
export function moneyInCents(input: string) {
  if (!/^\d{1,7}([.,]\d{1,2})?$/.test(input.trim())) return null;
  return Math.round(Number(input.replace(",", ".")) * 100);
}
