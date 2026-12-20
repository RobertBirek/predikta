import { describe, expect, it } from "vitest";
import {
  autocorrelation,
  chiSquareTest,
  computeJaccardSimilarity,
  entropy,
  frequencyDistribution,
  getTopSimilarDraws,
  memoryOfBallsTest,
  modulusTest,
  moonPhase,
  pairFrequency,
  runsTest,
  simulateStrategy,
  spearmanCorrelation,
  tripleFrequency,
} from "@/features/domains/draws/stats";

// Testy jednostkowe czystych funkcji statystycznych z domeny draws.
// Wszystkie funkcje są deterministyczne z wyjątkiem simulateStrategy,
// którą stabilizujemy przez mock Math.random. Komentarze po polsku.

describe("draws — chiSquareTest", () => {
  it("nie traci małych prawdopodobieństw w prawym ogonie", () => {
    const p = chiSquareTest([100, 0], [50, 50]).pValue;
    expect(p / 1.5239706048321e-23).toBeCloseTo(1, 9);
  });
  it.each([
    [52.5, 0.30388547353068623],
    [69, 0.0251062118779],
  ])("ogon χ² dla 48 stopni swobody, x=%s", (x, p) => {
    const expected = Array(49).fill(100);
    const observed = expected.slice();
    const delta = Math.sqrt(50 * x);
    observed[0] += delta;
    observed[1] -= delta;
    expect(chiSquareTest(observed, expected).pValue).toBeCloseTo(p, 10);
  });
  it("koryguje częstości losowania bez zwracania", () => {
    expect(chiSquareTest([12, 8, 10, 10], [10, 10, 10, 10], 2).chi2).toBeCloseTo(1.2, 10);
  });
  it("zwraca chi2 = 0 i pValue = 1 dla identycznych rozkładów", () => {
    const r = chiSquareTest([10, 10], [10, 10]);
    expect(r.chi2).toBe(0);
    expect(r.pValue).toBe(1);
    expect(r.degreesOfFreedom).toBe(1);
  });

  it("oblicza stopnie swobody jako length(observed) - 1", () => {
    expect(chiSquareTest([1, 2, 3], [2, 2, 2]).degreesOfFreedom).toBe(2);
  });

  it("obsługuje pustą tablicę (dof = -1, pValue = 1)", () => {
    const r = chiSquareTest([], []);
    expect(r.chi2).toBe(0);
    expect(r.pValue).toBe(1);
    expect(r.degreesOfFreedom).toBe(-1);
  });

  it("oblicza chi2 dla znanego rozkładu [10,5] vs [7.5,7.5]", () => {
    const r = chiSquareTest([10, 5], [7.5, 7.5]);
    expect(r.chi2).toBeCloseTo(1.6666666666666667, 10);
    expect(r.pValue).toBeCloseTo(0.19670561073686232, 6);
    expect(r.degreesOfFreedom).toBe(1);
  });

  it("pomija składniki z oczekiwaną wartością 0", () => {
    // (5-10)^2/10 = 2.5; składnik dla expected=0 jest ignorowany.
    const r = chiSquareTest([5, 5], [0, 10]);
    expect(r.chi2).toBeCloseTo(2.5, 10);
    expect(r.pValue).toBeCloseTo(0.11384630713843491, 6);
  });

  it("pValue maleje wraz ze wzrostem chi2", () => {
    const small = chiSquareTest([10, 5], [7.5, 7.5]);
    const large = chiSquareTest([20, 5], [12.5, 12.5]);
    expect(large.chi2).toBeCloseTo(9, 10);
    expect(large.pValue).toBeLessThan(small.pValue);
    // P(χ²(1) >= 9) = erfc(3 / √2).
    expect(large.pValue).toBeCloseTo(0.0026997960632601913, 12);
  });
});

describe("draws — runsTest", () => {
  it("sekwencja naprzemienna [0,1,0,1] daje maksymalną liczbę serii", () => {
    const r = runsTest([0, 1, 0, 1]);
    expect(r.runs).toBe(4);
    expect(r.n1).toBe(2);
    expect(r.n2).toBe(2);
    expect(r.z).toBeCloseTo(1.224744871391589, 8);
    expect(r.pValue).toBeCloseTo(0.2206713619, 6);
  });

  it("sekwencja rosnąca [1,2,3,4] daje dwie serie (z ujemnym z)", () => {
    const r = runsTest([1, 2, 3, 4]);
    expect(r.runs).toBe(2);
    expect(r.z).toBeCloseTo(-1.224744871391589, 8);
    expect(r.pValue).toBeCloseTo(0.2206713619, 6);
  });

  it("stała sekwencja zwraca pValue = 1 bez serii powyżej średniej", () => {
    const r = runsTest([5, 5, 5, 5]);
    expect(r.z).toBe(0);
    expect(r.pValue).toBe(1);
    expect(r.runs).toBe(1);
    expect(r.n1).toBe(0);
    expect(r.n2).toBe(4);
  });

  it("pojedynczy element zwraca pValue = 1", () => {
    const r = runsTest([1]);
    expect(r).toEqual({ z: 0, pValue: 1, runs: 1, n1: 0, n2: 1 });
  });

  it("pusta tablica zwraca zerową statystykę bez rzucania wyjątku", () => {
    expect(runsTest([])).toEqual({ z: 0, pValue: 1, runs: 1, n1: 0, n2: 0 });
  });
});

describe("draws — autocorrelation", () => {
  it("oblicza ACF dla liniowej sekwencji [1,2,3,4]", () => {
    const r = autocorrelation([1, 2, 3, 4], 10);
    // maxLag jest ograniczane do n - 2 = 2.
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ lag: 1, bounds: 0.98 });
    expect(r[0].acf).toBeCloseTo(0.25, 10);
    expect(r[1]).toMatchObject({ lag: 2 });
    expect(r[1].acf).toBeCloseTo(-0.3, 10);
  });

  it("stała sekwencja ma zerowy ACF (zerowa wariancja)", () => {
    const r = autocorrelation([5, 5, 5, 5], 2);
    expect(r.map((x) => x.acf)).toEqual([0, 0]);
  });

  it("pusta tablica zwraca pustą listę", () => {
    expect(autocorrelation([], 3)).toEqual([]);
  });

  it("pojedynczy element zwraca pustą listę", () => {
    expect(autocorrelation([7], 3)).toEqual([]);
  });

  it("maxLag = 0 zwraca pustą listę", () => {
    expect(autocorrelation([1, 2, 3], 0)).toEqual([]);
  });
});

describe("draws — entropy", () => {
  it("stała sekwencja ma entropię 0", () => {
    expect(entropy([5, 5, 5, 5], 4)).toBe(0);
  });

  it("równomierny rozkład w 2 binach ma entropię 1", () => {
    expect(entropy([1, 2, 3, 4], 2)).toBe(1);
  });

  it("pusta tablica zwraca 0", () => {
    expect(entropy([], 2)).toBe(0);
  });

  it("pojedynczy element zwraca 0", () => {
    expect(entropy([42], 3)).toBe(0);
  });
});

describe("draws — frequencyDistribution", () => {
  it("zlicza obserwacje w zadanym zakresie", () => {
    const r = frequencyDistribution(
      [
        [1, 2],
        [2, 3],
      ],
      1,
      3,
    );
    expect(r).toEqual([
      { number: 1, observed: 1, expected: 4 / 3, percent: 25 },
      { number: 2, observed: 2, expected: 4 / 3, percent: 50 },
      { number: 3, observed: 1, expected: 4 / 3, percent: 25 },
    ]);
  });

  it("ignoruje liczby spoza zakresu", () => {
    const r = frequencyDistribution([[0, 1, 2, 4]], 1, 3);
    expect(r.map((x) => x.observed)).toEqual([1, 1, 0]);
    expect(r[0].percent).toBe(50);
    expect(r[2].percent).toBe(0);
  });

  it("pusta lista zwraca zerowe wartości", () => {
    const r = frequencyDistribution([], 1, 3);
    expect(r.every((x) => x.observed === 0 && x.expected === 0 && x.percent === 0)).toBe(true);
  });
});

describe("draws — tripleFrequency", () => {
  it("pojedyncza trójka w pełnym zakresie ma expected = 1", () => {
    expect(tripleFrequency([[1, 2, 3]], 1, 3)).toEqual([{ triple: [1, 2, 3], observed: 1, expected: 1 }]);
  });

  it("losowanie 4 liczb daje 4 trójki, każda observed = 1", () => {
    const r = tripleFrequency([[1, 2, 3, 4]], 1, 4);
    expect(r).toHaveLength(4);
    expect(r.every((x) => x.observed === 1 && x.expected === 1)).toBe(true);
  });

  it("ogranicza wynik do 30 najczęstszych trójek", () => {
    const r = tripleFrequency([[1, 2, 3, 4, 5, 6, 7, 8]], 1, 8);
    expect(r).toHaveLength(30);
    expect(r.every((x) => x.observed === 1)).toBe(true);
  });

  it("pusta lista zwraca pustą tablicę", () => {
    expect(tripleFrequency([], 1, 3)).toEqual([]);
  });
});

describe("draws — computeJaccardSimilarity", () => {
  it("identyczne zbiory dają podobieństwo 1", () => {
    expect(computeJaccardSimilarity([1, 2, 3], [1, 2, 3])).toBe(1);
  });

  it("rozłączne zbiory dają podobieństwo 0", () => {
    expect(computeJaccardSimilarity([1, 2], [3, 4])).toBe(0);
  });

  it("częściowe przecięcie liczone jako przecięcie/unia", () => {
    expect(computeJaccardSimilarity([1, 2, 3], [2, 3, 4])).toBe(0.5);
  });

  it("oba zbiory puste zwracają 0 (brak dzielenia przez zero)", () => {
    expect(computeJaccardSimilarity([], [])).toBe(0);
  });

  it("duplikaty w wejściu są ignorowane (działanie na zbiorze)", () => {
    expect(computeJaccardSimilarity([1, 1, 2], [1, 2])).toBe(1);
  });
});

describe("draws — getTopSimilarDraws", () => {
  const draws = [
    { numbers: [1, 2, 3, 4] },
    { numbers: [1, 2, 3, 5], date: "d1" },
    { numbers: [1, 2, 6, 7], date: "d2" },
    { numbers: [8, 9, 10, 11], date: "d3" },
  ];

  it("mniej niż 2 losowania zwraca pustą listę", () => {
    expect(getTopSimilarDraws([{ numbers: [1] }], 0)).toEqual([]);
  });

  it("zwraca podobne losowania posortowane malejąco, z pominięciem celu", () => {
    const r = getTopSimilarDraws(draws, 0, 2);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ index: 1, date: "d1" });
    expect(r[0].similarity).toBeCloseTo(0.6, 10);
    expect(r[1]).toMatchObject({ index: 2, date: "d2" });
    expect(r[1].similarity).toBeCloseTo(1 / 3, 10);
    // Cel (index 0) nie może znaleźć się w wynikach.
    expect(r.map((x) => x.index)).not.toContain(0);
  });

  it("respektuje limit maxResults", () => {
    expect(getTopSimilarDraws(draws, 0, 1)).toHaveLength(1);
  });
});

describe("draws — pairFrequency", () => {
  it("pojedyncza para w pełnym zakresie ma expected = 1", () => {
    expect(pairFrequency([[1, 2]], 1, 2)).toEqual([{ pair: [1, 2], observed: 1, expected: 1 }]);
  });

  it("losowanie 3 liczb daje 3 pary, każda observed = 1", () => {
    const r = pairFrequency([[1, 2, 3]], 1, 3);
    expect(r).toHaveLength(3);
    expect(r.every((x) => x.observed === 1 && x.expected === 1)).toBe(true);
  });

  it("ogranicza wynik do 50 najczęstszych par", () => {
    const r = pairFrequency([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], 1, 11);
    expect(r).toHaveLength(50);
    expect(r.every((x) => x.observed === 1)).toBe(true);
  });

  it("pusta lista zwraca pustą tablicę", () => {
    expect(pairFrequency([], 1, 3)).toEqual([]);
  });
});

describe("draws — moonPhase", () => {
  it("zwraca deterministyczną fazę dla znanej daty", () => {
    expect(moonPhase(new Date("2000-01-06T18:14:00Z"))).toBeCloseTo(0, 8);
  });

  it("zwraca deterministyczną fazę dla epoki J2000", () => {
    expect(moonPhase(new Date("2000-01-01T12:00:00Z"))).toBeCloseTo(0.822, 3);
  });

  it("faza zawsze mieści się w przedziale [0, 1)", () => {
    const dates = [
      new Date("1970-01-01T00:00:00Z"),
      new Date("2026-08-15T00:00:00Z"),
      new Date("2038-01-19T03:14:07Z"),
    ];
    for (const d of dates) {
      const phase = moonPhase(d);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
    }
  });
});

describe("draws — spearmanCorrelation", () => {
  it("uses midranks and omits significance for small samples", () => {
    expect(spearmanCorrelation([1, 1, 2, 2], [1, 2, 3, 4])?.r).toBeCloseTo(0.89442719);
    expect(spearmanCorrelation([1, 2, 3], [3, 2, 1])).toEqual({ r: -1, pValue: null });
    expect(spearmanCorrelation([1, 1, 1, 1], [1, 2, 3, 4])).toBeNull();
    expect(spearmanCorrelation([1, 2], [1, 2])).toBeNull();
  });
});

describe("draws — memoryOfBallsTest", () => {
  it.each([
    [6, 49, 36],
    [5, 50, 25],
    [20, 70, 400],
  ])("matches hypergeometric moments for %i/%i", (k, n, expected) => {
    const draw = Array.from({ length: k }, (_, i) => i + 1);
    const result = memoryOfBallsTest(Array(n + 1).fill(draw), n);
    expect(result?.expected).toBeCloseTo(expected);
    expect(result?.variance).toBeCloseTo((expected * (n - k) ** 2) / (n * (n - 1)));
  });
  it("omits p-values for a single pair", () => {
    expect(
      memoryOfBallsTest(
        [
          [1, 2],
          [2, 3],
        ],
        49,
      ),
    ).toMatchObject({ observed: 1, pValue: null });
    expect(memoryOfBallsTest([[1, 2]], 49)).toBeNull();
  });
});

describe("draws — modulusTest", () => {
  it("liczy chi2 per mod dla zadanego zakresu", () => {
    const r = modulusTest([1, 2, 3, 4], 3);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ mod: 2, chi2: 0, pValue: 1 });
    expect(r[1].mod).toBe(3);
    expect(r[1].chi2).toBeCloseTo(0.5, 10);
    expect(r[1].pValue).toBeCloseTo(0.7788007861728539, 6);
  });

  it("wyraźna nierównomierność podnosi chi2", () => {
    const r = modulusTest([2, 4, 6, 8], 2);
    expect(r).toHaveLength(1);
    expect(r[0].chi2).toBeCloseTo(4, 10);
  });

  it("maxMod < 2 zwraca pustą tablicę", () => {
    expect(modulusTest([1, 2, 3, 4], 1)).toEqual([]);
  });
});

describe("draws — simulateStrategy", () => {
  it("reports all matches without assuming prize values", () => {
    const full = [1, 2, 3, 4, 5, 6, 7];
    expect(simulateStrategy([full, [], [1]], 7, 1, 7, 2)).toEqual({ hitDistribution: [2, 2, 0, 0, 0, 0, 0, 2] });
    expect(() => simulateStrategy([], 8, 1, 7, 1)).toThrow(RangeError);
  });
});
