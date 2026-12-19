export type Trial = { date: string; numbers: number[] };
export function readRule(text: string, max: number) {
  if (!/^\s*\d+(?:[ ,;]+\d+)*\s*$/.test(text)) return [];
  const ns = text
    .trim()
    .split(/[ ,;]+/)
    .map(Number);
  return ns.length <= 10 && new Set(ns).size === ns.length && ns.every((n) => n > 0 && n <= max) ? ns : [];
}
export function analyzeTrials(rows: Trial[], selected: number[], threshold: number, max: number) {
  if (!rows.length || !selected.length || threshold < 1 || threshold > selected.length) return null;
  const line = rows.map(({ date, numbers }) => ({ date, hits: selected.filter((n) => numbers.includes(n)) }));
  const together = line.filter((r) => r.hits.length === selected.length).length;
  const passed = line.filter((r) => r.hits.length >= threshold).length;
  const mean = line.reduce((s, r) => s + r.hits.length, 0) / rows.length;
  const baseline = rows.reduce((s, r) => s + (r.numbers.length * selected.length) / max, 0) / rows.length;
  const partners = Array.from({ length: max }, (_, i) => i + 1)
    .filter((n) => !selected.includes(n))
    .map((n) => ({
      n,
      count: rows.filter((r, i) => line[i].hits.length === selected.length && r.numbers.includes(n)).length,
    }))
    .filter((p) => p.count)
    .sort((a, b) => b.count - a.count || a.n - b.n)
    .slice(0, 5);
  return { line, passed, together, mean, baseline, partners };
}
