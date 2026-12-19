import { validTicket, type TicketGame, type SavedTicket } from "./ticketChecks";
import type { Trial } from "./lab";

export type StrategyTicket = SavedTicket & { generation_mode: string };
const labels = new Map(
  Object.entries({
    random: "Losowy",
    hot: "Najczęstsze",
    cold: "Najrzadsze",
    balanced: "Zrównoważony",
    pro: "Pro",
    "anti-popular": "Anti-popular",
    wheel: "System",
    manual: "Ręczny",
  }),
);
export const decimal = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 2 });
export function personalReport(game: TicketGame, tickets: StrategyTicket[], trials: Trial[]) {
  const groups = new Map<
    string,
    { name: string; size: number; sets: number; checks: number; hits: number; expected: number; peak: number }
  >();
  let waiting = 0,
    invalid = 0;
  const rows = [];
  const pool = game.main_numbers_max - game.main_numbers_min + 1;
  for (const ticket of tickets) {
    if (!validTicket(ticket, game)) {
      invalid++;
      continue;
    }
    const draws = trials.filter((d) => Date.parse(d.date) > Date.parse(ticket.created_at));
    if (!draws.length) {
      waiting++;
      continue;
    }
    const size = ticket.main_numbers.length;
    const name = labels.get(ticket.generation_mode) ?? "Inny";
    const key = name + " · " + size;
    const group = groups.get(key) ?? { name, size, sets: 0, checks: 0, hits: 0, expected: 0, peak: 0 };
    group.sets++;
    let hits = 0;
    let best = { date: "", matched: [] as number[] };
    for (const draw of draws) {
      const matched = ticket.main_numbers.filter((n) => draw.numbers.includes(n));
      if (!best.date || matched.length > best.matched.length) best = { date: draw.date, matched };
      hits += matched.length;
      group.expected += (size * draw.numbers.length) / pool;
    }
    group.checks += draws.length;
    group.hits += hits;
    group.peak = Math.max(group.peak, best.matched.length);
    groups.set(key, group);
    rows.push({
      id: ticket.id,
      name,
      numbers: ticket.main_numbers,
      created: ticket.created_at,
      best,
      checks: draws.length,
      hits,
    });
  }
  const stats = Array.from(groups.values()).map((g) => ({
    ...g,
    mean: g.hits / g.checks,
    baseline: g.expected / g.checks,
  }));
  return { rows, stats, waiting, invalid, checks: stats.reduce((n, g) => n + g.checks, 0) };
}
export type PersonalReport = ReturnType<typeof personalReport>;
export function personalAnswer(report: PersonalReport, question: string) {
  const q = question.trim().toLocaleLowerCase("pl-PL");
  if (/przewid|progno|wygr|padn|obstaw|typow|typuj|zagra|szans|następn|jutro|wybrać|poleć|przysz/.test(q))
    return "Z historii nie da się ustalić przyszłych wyników ani wskazać sposobu na wygraną.";
  if (!report.checks) return "Brak losowań w próbie po zapisaniu poprawnego zestawu.";
  if (/najwię|najlep|rekord|maksym/.test(q)) {
    const max = Math.max(...report.stats.map((g) => g.peak));
    if (!max) return "Żaden zestaw nie trafił liczby głównej w tej próbie.";
    const leaders = report.rows.filter((t) => t.best.matched.length === max);
    const t = leaders[0];
    return `Najwięcej trafień w jednym losowaniu · ${max}. Taki wynik uzyskało zestawów · ${leaders.length}. Przykład · ${t.numbers.join(", ")} (${t.name}), ${new Date(t.best.date).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" })}. Trafione liczby · ${t.best.matched.join(", ")}.`;
  }
  if (/porów|strateg|tryb|losow[eyą]|średni/.test(q)) {
    const intro =
      new Set(report.stats.map((s) => s.name)).size < 2
        ? "W próbie jest jeden tryb. Do porównania potrzeba drugiego. "
        : "";
    return (
      intro +
      report.stats
        .map(
          (g) =>
            `${g.name} (${g.size} liczb) · średnio ${decimal(g.mean)} trafień, losowo oczekiwano ${decimal(g.baseline)}. Porównań · ${g.checks}.`,
        )
        .join("\n") +
      " Różnica w próbie nie świadczy o przewadze."
    );
  }
  if (/ile|traf|kupon|zestaw|podsum/.test(q))
    return `Zestawy z wynikami · ${report.rows.length}. Porównania · ${report.checks}. Łącznie trafień liczb głównych · ${report.stats.reduce((n, g) => n + g.hits, 0)}. Zestawy bez późniejszego wyniku · ${report.waiting}.`;
  return "Zapytaj o liczbę porównań, najwięcej trafień lub średnią dla poszczególnych trybów.";
}

export function strategySummary(report: PersonalReport) {
  return report.stats.map(({ name, size, sets, checks, mean, baseline, peak }) => ({
    name,
    size,
    sets,
    checks,
    mean: Number(mean.toFixed(2)),
    baseline: Number(baseline.toFixed(2)),
    peak,
  }));
}
