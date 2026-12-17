// Statistical analysis utilities for draw results
// All functions are educational — none provide predictive advantage.

export function chiSquareTest(
  observed: number[],
  expected: number[],
): { chi2: number; pValue: number; degreesOfFreedom: number } {
  const degreesOfFreedom = observed.length - 1;
  let chi2 = 0;
  for (let i = 0; i < observed.length; i++) {
    if (expected[i] > 0) {
      chi2 += (observed[i] - expected[i]) ** 2 / expected[i];
    }
  }
  // Approximate p-value using chi-square distribution
  const pValue = chiSquarePValue(chi2, degreesOfFreedom);
  return { chi2, pValue, degreesOfFreedom };
}

// Regularized Gamma function (Lanczos approximation) for chi-square p-value
function chiSquarePValue(chi2: number, df: number): number {
  if (chi2 <= 0 || df <= 0) return 1;
  return 1 - regularizedGamma(df / 2, chi2 / 2);
}

function regularizedGamma(a: number, x: number): number {
  if (x < 0 || a <= 0) return 0;
  if (x < a + 1) return gammaSeries(a, x);
  return 1 - gammaCF(a, x); // continued fraction for large x
}

function gammaSeries(a: number, x: number): number {
  if (x === 0) return 0;
  let sum = 1 / a;
  let term = sum;
  for (let n = 1; n < 200; n++) {
    term *= x / (a + n);
    sum += term;
    if (Math.abs(term) < Math.abs(sum) * 1e-14) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
}

function gammaCF(a: number, x: number): number {
  const FLOAT_MAX = 1e30;
  let b = x + 1 - a;
  let c = 1 / FLOAT_MAX;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FLOAT_MAX) d = FLOAT_MAX;
    c = b + an / c;
    if (Math.abs(c) < FLOAT_MAX) c = FLOAT_MAX;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function logGamma(x: number): number {
  const coeff = [76.18009173, -86.50532033, 24.01409824, -1.23173957, 0.00121, -5.4e-6];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += coeff[j] / y;
  }
  return -tmp + Math.log((2.506628274631 * ser) / x);
}

export function runsTest(data: number[]): { z: number; pValue: number; runs: number; n1: number; n2: number } {
  const mean = data.reduce((s, v) => s + v, 0) / data.length;
  const binary = data.map((v) => (v > mean ? 1 : 0));
  const n1 = binary.filter((b) => b === 1).length;
  const n2 = binary.filter((b) => b === 0).length;
  if (n1 === 0 || n2 === 0) return { z: 0, pValue: 1, runs: 1, n1, n2 };

  let runs = 1;
  for (let i = 1; i < binary.length; i++) {
    if (binary[i] !== binary[i - 1]) runs++;
  }

  const n = n1 + n2;
  const expectedRuns = (2 * n1 * n2) / n + 1;
  const variance = (2 * n1 * n2 * (2 * n1 * n2 - n)) / (n * n * (n - 1));
  if (variance <= 0) return { z: 0, pValue: 1, runs, n1, n2 };

  const z = (runs - expectedRuns) / Math.sqrt(variance);
  const pValue = 2 * (1 - standardNormalCDF(Math.abs(z)));
  return { z, pValue, runs, n1, n2 };
}

function standardNormalCDF(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const t = 1 / (1 + p * x);
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

export function autocorrelation(data: number[], maxLag: number): { lag: number; acf: number; bounds: number }[] {
  const n = data.length;
  const mean = data.reduce((s, v) => s + v, 0) / n;
  const variance = data.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const bounds = 1.96 / Math.sqrt(n);
  const results: { lag: number; acf: number; bounds: number }[] = [];

  for (let lag = 1; lag <= Math.min(maxLag, n - 2); lag++) {
    let cov = 0;
    for (let i = 0; i < n - lag; i++) {
      cov += (data[i] - mean) * (data[i + lag] - mean);
    }
    results.push({
      lag,
      acf: variance > 0 ? cov / (variance * (n - lag)) : 0,
      bounds,
    });
  }
  return results;
}

export function entropy(data: number[], bins: number): number {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const counts = new Array(bins).fill(0);
  for (const v of data) {
    const idx = Math.min(bins - 1, Math.floor(((v - min) / range) * bins));
    counts[idx]++;
  }
  const n = data.length;
  let ent = 0;
  for (const c of counts) {
    if (c > 0) {
      const p = c / n;
      ent -= p * Math.log2(p);
    }
  }
  return ent;
}

export function frequencyDistribution(
  data: number[][],
  min: number,
  max: number,
): { number: number; observed: number; expected: number; percent: number }[] {
  const range = max - min + 1;
  const counts = new Array(range).fill(0);
  let total = 0;
  for (const draw of data) {
    for (const n of draw) {
      if (n >= min && n <= max) {
        counts[n - min]++;
        total++;
      }
    }
  }
  const expected = total / range;
  return counts.map((count, i) => ({
    number: i + min,
    observed: count,
    expected: Math.round(expected * 100) / 100,
    percent: total > 0 ? Math.round((count / total) * 10000) / 100 : 0,
  }));
}

export function tripleFrequency(
  data: number[][],
  min: number,
  max: number,
): { triple: [number, number, number]; observed: number; expected: number }[] {
  const range = max - min + 1;
  const tripleCounts = new Map<string, number>();
  let totalTriples = 0;
  for (const draw of data) {
    const sorted = [...draw].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        for (let k = j + 1; k < sorted.length; k++) {
          const key = `${sorted[i]},${sorted[j]},${sorted[k]}`;
          tripleCounts.set(key, (tripleCounts.get(key) ?? 0) + 1);
          totalTriples++;
        }
      }
    }
  }
  const totalCombinations = (range * (range - 1) * (range - 2)) / 6;
  const expected = totalTriples / totalCombinations;
  return Array.from(tripleCounts.entries())
    .map(([key, count]) => {
      const [a, b, c] = key.split(",").map(Number);
      return {
        triple: [a, b, c] as [number, number, number],
        observed: count,
        expected: Math.round(expected * 100) / 100,
      };
    })
    .sort((a, b) => b.observed - a.observed)
    .slice(0, 30);
}

export function computeJaccardSimilarity(drawA: number[], drawB: number[]): number {
  const setA = new Set(drawA);
  const setB = new Set(drawB);
  let intersection = 0;
  let union = setA.size + setB.size;
  for (const n of setA) {
    if (setB.has(n)) intersection++;
  }
  union -= intersection;
  return union > 0 ? intersection / union : 0;
}

export function getTopSimilarDraws(
  draws: { numbers: number[]; date?: string; drawSystemId?: number }[],
  targetIndex: number,
  maxResults = 10,
): { index: number; similarity: number; date?: string; drawSystemId?: number }[] {
  if (draws.length < 2) return [];
  const target = draws[targetIndex];
  const similarities: { index: number; similarity: number; date?: string; drawSystemId?: number }[] = [];
  for (let i = 0; i < draws.length; i++) {
    if (i === targetIndex) continue;
    similarities.push({
      index: i,
      similarity: computeJaccardSimilarity(target.numbers, draws[i].numbers),
      date: draws[i].date,
      drawSystemId: draws[i].drawSystemId,
    });
  }
  return similarities.sort((a, b) => b.similarity - a.similarity).slice(0, maxResults);
}

export function pairFrequency(
  data: number[][],
  min: number,
  max: number,
): { pair: [number, number]; observed: number; expected: number }[] {
  const range = max - min + 1;
  const pairCounts = new Map<string, number>();
  let totalPairs = 0;
  for (const draw of data) {
    const sorted = [...draw].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const key = `${sorted[i]},${sorted[j]}`;
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
        totalPairs++;
      }
    }
  }
  const totalCombinations = (range * (range - 1)) / 2;
  const expected = totalPairs / totalCombinations;
  return Array.from(pairCounts.entries())
    .map(([key, count]) => {
      const [a, b] = key.split(",").map(Number);
      return { pair: [a, b] as [number, number], observed: count, expected: Math.round(expected * 100) / 100 };
    })
    .sort((a, b) => b.observed - a.observed)
    .slice(0, 50);
}

// -- Szalone hipotezy --

export function moonPhase(date: Date): number {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const julian =
    367 * year -
    Math.floor((7 * (year + Math.floor((month + 9) / 12))) / 4) +
    Math.floor((275 * month) / 9) +
    day -
    730531.5;
  const phase = ((julian - 2451550.1) / 29.530588853) % 1;
  return phase < 0 ? phase + 1 : phase;
}

export function spearmanCorrelation(x: number[], y: number[]) {
  const n = x.length;
  if (n < 3 || y.length !== n || ![...x, ...y].every(Number.isFinite)) return null;
  const rank = (arr: number[]) => {
    const sorted = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks = new Array<number>(n);
    for (let i = 0; i < n; ) {
      let end = i + 1;
      while (end < n && sorted[end].v === sorted[i].v) end++;
      const centered = (i + end - n) / 2;
      for (; i < end; i++) ranks[sorted[i].i] = centered;
    }
    return ranks;
  };
  const rx = rank(x),
    ry = rank(y);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
  const denominator = Math.sqrt(dot(rx, rx) * dot(ry, ry));
  if (!denominator) return null;
  const r = dot(rx, ry) / denominator;
  // Przybliżenie normalne rozkładu permutacyjnego tylko dla dużych prób.
  return { r, pValue: n < 30 ? null : 2 * (1 - standardNormalCDF(Math.abs(r) * Math.sqrt(n - 1))) };
}

export function memoryOfBallsTest(draws: number[][], pool: number) {
  if (draws.length < 2 || !Number.isInteger(pool) || pool < 2) return null;
  let observed = 0,
    expected = 0,
    variance = 0;
  for (let i = 0; i < draws.length; i++) {
    const current = new Set(draws[i]);
    if (!current.size || current.size !== draws[i].length || current.size > pool) return null;
    if (i === 0) continue;
    const a = draws[i - 1].length,
      b = current.size;
    observed += draws[i - 1].filter((n) => current.has(n)).length;
    expected += (a * b) / pool;
    variance += (a * b * (pool - a) * (pool - b)) / (pool * pool * (pool - 1));
  }
  if (variance <= 0) return null;
  const chi2 = (observed - expected) ** 2 / variance;
  return {
    observed,
    expected,
    variance,
    chi2,
    pValue: draws.length < 31 || expected < 5 ? null : chiSquarePValue(chi2, 1),
    n: draws.length - 1,
  };
}

export function modulusTest(
  drawSystemIds: number[],
  maxMod: number,
): Array<{ mod: number; chi2: number; pValue: number }> {
  const results: Array<{ mod: number; chi2: number; pValue: number }> = [];
  for (let mod = 2; mod <= maxMod; mod++) {
    const counts = new Array(mod).fill(0);
    for (const id of drawSystemIds) {
      counts[((id % mod) + mod) % mod]++;
    }
    const expected = drawSystemIds.length / mod;
    const chi2 = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
    const pValue = chiSquarePValue(chi2, mod - 1);
    results.push({ mod, chi2, pValue });
  }
  return results;
}

export function simulateStrategy(
  historicalDraws: number[][],
  pickCount: number,
  rangeMin: number,
  rangeMax: number,
  simulations: number,
) {
  if (!Number.isInteger(pickCount) || pickCount < 1 || pickCount > rangeMax - rangeMin + 1)
    throw new RangeError("Nieprawidłowa pula");
  const hitDistribution = new Array<number>(pickCount + 1).fill(0);
  const draws = historicalDraws.map((draw) => new Set(draw));
  for (let i = 0; i < simulations; i++) {
    const pool = Array.from({ length: rangeMax - rangeMin + 1 }, (_, n) => n + rangeMin);
    const pick = Array.from({ length: pickCount }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    for (const draw of draws) {
      let hits = 0;
      for (const n of pick) if (draw.has(n)) hits++;
      hitDistribution[hits]++;
    }
  }
  return { hitDistribution };
}
