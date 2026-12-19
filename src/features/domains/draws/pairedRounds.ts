import { simulate, type LabData, type Round } from "./experiment";

function same(a: number[], b: number[]) {
  return (
    a.length === b.length &&
    new Set(a).size === a.length &&
    new Set(b).size === b.length &&
    a.every((n) => b.includes(n))
  );
}
function moments(rounds: Round[]) {
  const seen = new Set<number>(),
    duplicates = new Set<number>();
  for (const r of rounds) {
    if (!r.draw) continue;
    const date = Date.parse(r.draw.date);
    if (seen.has(date)) duplicates.add(date);
    seen.add(date);
  }
  return duplicates;
}

export function pairedRounds({ config, history, live }: LabData, limit: number) {
  const settled = live
    .filter((r) => r.draw)
    .sort((a, b) => Date.parse(b.draw!.date) - Date.parse(a.draw!.date))
    .slice(0, limit);
  const duplicates = moments(live);
  const dates = new Set<number>();
  for (const draw of history) {
    const date = Date.parse(draw.date);
    if (dates.has(date)) duplicates.add(date);
    dates.add(date);
  }
  const simulated = new Map(simulate(config, history, 500).map((r) => [Date.parse(r.draw!.date), r]));
  const pairs = settled.flatMap((r) => {
    const draw = r.draw!;
    const time = Date.parse(draw.date);
    const replay = simulated.get(time);
    if (!replay || duplicates.has(time) || !(Date.parse(r.saved) < time) || !same(draw.numbers, replay.draw!.numbers))
      return [];
    const names = Object.keys(replay.picks);
    if (
      names.some(
        (k) =>
          !Array.isArray(r.picks[k]) ||
          r.picks[k].length !== config.size ||
          new Set(r.picks[k]).size !== config.size ||
          r.picks[k].some((n) => !Number.isInteger(n) || n < 1 || n > config.pool),
      )
    )
      return [];
    return [{ saved: r.saved, draw, actual: r.picks, replay: replay.picks }];
  });
  const rows = Object.keys(pairs[0]?.replay ?? {}).map((name) => {
    const matches = pairs.map((p) => {
      const actual = p.actual[name],
        replay = p.replay[name];
      const hits = (ns: number[]) => ns.filter((n) => p.draw.numbers.includes(n)).length;
      return {
        saved: p.saved,
        date: p.draw.date,
        numbers: p.draw.numbers,
        actual,
        replay,
        identical: same(actual, replay),
        a: hits(actual),
        b: hits(replay),
      };
    });
    const total = matches.reduce((s, m) => s + m.a, 0),
      sim = matches.reduce((s, m) => s + m.b, 0);
    return {
      name,
      matches,
      identical: matches.filter((m) => m.identical).length,
      actual: total / pairs.length,
      replay: sim / pairs.length,
      difference: (total - sim) / pairs.length,
    };
  });
  return { rows, checked: settled.length, matched: pairs.length };
}
