export type LabDraw = { date: string; numbers: number[] };
export type LabConfig = { pool: number; size: number };
export type Picks = Record<string, number[]>;
export type Round = { saved: string; picks: Picks; draw: LabDraw | null };
export type LabData = { config: LabConfig; history: LabDraw[]; live: Round[] };
export const training = 30;

// Deterministic tie breaks and sampling depend only on the preceding window.
export function strategies(config: LabConfig, past: LabDraw[]): Picks {
  const { pool, size } = config;
  if (past.length !== training || size < 1 || size > pool || pool > 100) throw Error("Niepełna próba.");
  const values = Array.from({ length: pool }, (_, i) => i + 1);
  let state = 2166136261;
  for (const ch of JSON.stringify(past)) state = Math.imul(state ^ ch.charCodeAt(0), 16777619) >>> 0;
  function shuffle() {
    const a = [...values];
    for (let i = a.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 4294967296) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const counts = Array(pool + 1).fill(0);
  for (const d of past) for (const n of d.numbers) counts[n]++;
  const order = shuffle().sort((a, b) => counts[b] - counts[a]);
  const sorted = (a: number[]) => a.sort((x, y) => x - y);
  const random = sorted(shuffle().slice(0, size));
  let pro = random;
  for (let i = 0; i < 100; i++) {
    const a = sorted(shuffle().slice(0, size));
    const sum = a.reduce((s, n) => s + n, 0);
    if (Math.abs(a.filter((n) => n % 2 === 0).length - size / 2) > Math.max(1, Math.floor(size / 4))) continue;
    if (a.some((n, k) => k >= 2 && n - a[k - 2] === 2)) continue;
    if (sum < size * (1 + 0.15 * (pool - 1)) || sum > size * (1 + 0.85 * (pool - 1))) continue;
    pro = a;
    break;
  }
  const picks: Picks = {
    Losowy: random,
    Najczęstsze: sorted(order.slice(0, size)),
    Najrzadsze: sorted(order.slice(-size)),
    Zrównoważony: sorted([...order.slice(0, Math.ceil(size / 2)), ...order.slice(pool - Math.floor(size / 2))]),
    Pro: pro,
  };
  if (pool - 31 >= size)
    picks["Anti-popular"] = sorted(
      shuffle()
        .filter((n) => n > 31)
        .slice(0, size),
    );
  return picks;
}

export function simulate(config: LabConfig, history: LabDraw[], limit: number): Round[] {
  const rows = history.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const runs: Round[] = [];
  for (let i = 0; i + training < rows.length && runs.length < limit; i++) {
    const draw = rows[i];
    const past = rows.slice(i + 1, i + 1 + training);
    if (Date.parse(past[0].date) >= Date.parse(draw.date)) continue;
    runs.push({ draw, picks: strategies(config, past), saved: past[0].date });
  }
  return runs;
}
export function rank(config: LabConfig, rounds: Round[], custom: number[] = []) {
  const completed = rounds.filter(
    (r): r is Round & { draw: LabDraw } => !!r.draw && Date.parse(r.draw.date) > Date.parse(r.saved),
  );
  if (!completed.length) return [];
  const names = Object.keys(completed[0].picks).filter((name) =>
    completed.every((r) => r.picks[name]?.length === config.size),
  );
  if (
    custom.length === config.size &&
    new Set(custom).size === config.size &&
    custom.every((n) => Number.isInteger(n) && n >= 1 && n <= config.pool)
  )
    names.push("Własny");
  return names
    .map((name) => {
      const results = completed.map(({ picks, draw }) => {
        const numbers = name === "Własny" ? custom : picks[name];
        return { date: draw.date, numbers, hits: numbers.filter((n) => draw.numbers.includes(n)).length };
      });
      const checks = results.length;
      const mean = results.reduce((s, r) => s + r.hits, 0) / checks;
      const baseline = completed.reduce((s, r) => s + (r.draw.numbers.length * config.size) / config.pool, 0) / checks;
      return {
        name,
        size: config.size,
        sets: name === "Własny" ? 1 : checks,
        checks,
        mean,
        baseline,
        peak: Math.max(...results.map((r) => r.hits)),
        results,
      };
    })
    .sort((a, b) => b.mean - a.mean || a.name.localeCompare(b.name, "pl"));
}
