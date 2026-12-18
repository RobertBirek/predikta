type Draw = { main_numbers: number[]; draw_date?: string | null };
type Rule = "frequent" | "rare";
function counts(draws: Draw[], pool: number[]) {
  return pool.map((n) => ({ n, count: draws.reduce((sum, r) => sum + Number(r.main_numbers.includes(n)), 0) }));
}
function randomSample(pool: number[], size: number, random: () => number) {
  const copy = [...pool];
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(random() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, size);
}
// Dane malejąco według daty. Dla każdej próby liczymy częstości wyłącznie w starszym oknie.
export function comparePeriods(
  draws: Draw[],
  min: number,
  max: number,
  size: number,
  width: number,
  rule: Rule,
  seed: number,
) {
  if (width < 1 || draws.length < width * 2 || size < 1 || size > max - min + 1 || max > 100) return null;
  const pool = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const recent = draws.slice(0, width),
    older = draws.slice(width, 2 * width);
  const past = counts(older, pool);
  const cells = counts(recent, pool).map(({ n, count }, i) => ({
    number: n,
    count,
    previous: past[i].count,
    delta: count - past[i].count,
    ago: draws.slice(0, width * 2).findIndex((d) => d.main_numbers.includes(n)),
  }));
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const trials = recent.map((draw, index) => {
    const order = counts(draws.slice(index + 1, index + 1 + width), pool).sort(
      (a, b) => (rule === "frequent" ? b.count - a.count : a.count - b.count) || a.n - b.n,
    );
    const chosen = order.slice(0, size).map((x) => x.n);
    const hits = (numbers: number[]) => numbers.filter((n) => draw.main_numbers.includes(n)).length;
    let total = 0;
    for (let i = 0; i < 100; i++) total += hits(randomSample(pool, size, random));
    return { date: draw.draw_date, hits: hits(chosen), random: total / 100 };
  });
  return { cells, trials, recent, older };
}
