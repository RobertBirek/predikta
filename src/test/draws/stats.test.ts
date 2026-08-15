import { afterEach, describe, expect, it, vi } from "vitest";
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
    expect(large.pValue).toBeCloseTo(0.0026591090197608525, 6);
  });
});

describe("draws — runsTest", () => {
  it("sekwencja naprzemienna [0,1,0,1] daje maksymalną liczbę serii", () => {
    const r = runsTest([0, 1, 0, 1]);
    expect(r.runs).toBe(4);
    expect(r.n1).toBe(2);
    expect(r.n2).toBe(2);
    expect(r.z).toBeCloseTo(1.224744871391589, 8);
    expect(r.pValue).toBeCloseTo(0.08326444141544798, 6);
  });

  it("sekwencja rosnąca [1,2,3,4] daje dwie serie (z ujemnym z)", () => {
    const r = runsTest([1, 2, 3, 4]);
    expect(r.runs).toBe(2);
    expect(r.z).toBeCloseTo(-1.224744871391589, 8);
    expect(r.pValue).toBeCloseTo(0.08326444141544798, 6);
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
    expect(r[0].acf).toBeCloseTo(1 / 3, 10);
    expect(r[1]).toMatchObject({ lag: 2 });
    expect(r[1].acf).toBeCloseTo(-0.6, 10);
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
      { number: 1, observed: 1, expected: 1.33, percent: 25 },
      { number: 2, observed: 2, expected: 1.33, percent: 50 },
      { number: 3, observed: 1, expected: 1.33, percent: 25 },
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
    expect(moonPhase(new Date("2000-01-06T18:00:00Z"))).toBeCloseTo(0.8406672307610279, 8);
  });

  it("zwraca deterministyczną fazę dla epoki J2000", () => {
    expect(moonPhase(new Date("2000-01-01T12:00:00Z"))).toBeCloseTo(0.6713512708083726, 8);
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
  it("idealna monotoniczność daje r = 1", () => {
    expect(spearmanCorrelation([1, 2, 3], [1, 2, 3])).toEqual({ r: 1, pValue: 0 });
  });

  it("idealna odwrotność daje r = -1", () => {
    expect(spearmanCorrelation([1, 2, 3], [3, 2, 1])).toEqual({ r: -1, pValue: 0 });
  });

  it("mniej niż 3 obserwacje zwraca r = 0 i pValue = 1", () => {
    expect(spearmanCorrelation([1, 2], [9, 8])).toEqual({ r: 0, pValue: 1 });
  });

  it("nieliniowa, ale monotoniczna zależność daje r = 1", () => {
    expect(spearmanCorrelation([1, 2, 3, 4], [1, 4, 9, 16]).r).toBe(1);
  });
});

describe("draws — memoryOfBallsTest", () => {
  it("identyczne kolejne losowania dają wysokie chi2", () => {
    const r = memoryOfBallsTest([
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect(r.n).toBe(3);
    expect(r.chi2).toBeCloseTo(141.06122448979593, 6);
    expect(r.pValue).toBeCloseTo(0, 6);
  });

  it("rozłączne kolejne losowania dają niskie chi2", () => {
    const r = memoryOfBallsTest([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(r.chi2).toBeCloseTo(0.061224489795918366, 10);
    expect(r.pValue).toBeCloseTo(0.8045709500313238, 6);
  });

  it("mniej niż 2 losowania zwraca statystykę zerową", () => {
    expect(memoryOfBallsTest([[1, 2, 3]])).toEqual({ chi2: 0, pValue: 1, n: 0 });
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

describe("draws — simulateStrategy (deterministycznie przez mock Math.random)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("3 trafienia wypłacają 24 i poprawnie liczą ROI", () => {
    const random = vi.spyOn(Math, "random");
    const seq = [0.05, 0.15, 0.25];
    random.mockImplementation(() => seq.shift() ?? 0.9);

    const r = simulateStrategy([[1, 2, 3]], 3, 1, 10, 1);
    expect(r.totalCost).toBe(3);
    expect(r.totalWins).toBe(24);
    expect(r.netReturn).toBe(21);
    expect(r.roi).toBe(700);
    expect(r.hitDistribution).toEqual([0, 0, 0, 1]);
  });

  it("6 trafień wypłaca 10 000 000", () => {
    const random = vi.spyOn(Math, "random");
    const seq = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55];
    random.mockImplementation(() => seq.shift() ?? 0.9);

    const r = simulateStrategy([[1, 2, 3, 4, 5, 6]], 6, 1, 10, 1);
    expect(r.totalWins).toBe(10_000_000);
    expect(r.netReturn).toBe(9_999_997);
    expect(r.hitDistribution).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  it("mniej niż 3 trafienia nie daje wygranej", () => {
    const random = vi.spyOn(Math, "random");
    const seq = [0.05, 0.15, 0.85];
    random.mockImplementation(() => seq.shift() ?? 0.9);

    const r = simulateStrategy([[1, 2, 3]], 3, 1, 10, 1);
    expect(r.totalWins).toBe(0);
    expect(r.netReturn).toBe(-3);
    expect(r.roi).toBe(-100);
    expect(r.hitDistribution).toEqual([0, 0, 1, 0]);
  });

  it("wiele symulacji sumuje koszty i trafienia", () => {
    const random = vi.spyOn(Math, "random");
    const seq = [0.05, 0.15, 0.25, 0.75, 0.85, 0.95];
    random.mockImplementation(() => seq.shift() ?? 0.9);

    // Symulacja 1: [1,2,3] -> 3 trafienia (24), symulacja 2: [8,9,10] -> 0 trafień.
    const r = simulateStrategy([[1, 2, 3]], 3, 1, 10, 2);
    expect(r.totalCost).toBe(6);
    expect(r.totalWins).toBe(24);
    expect(r.netReturn).toBe(18);
    expect(r.roi).toBe(300);
    expect(r.hitDistribution).toEqual([1, 0, 0, 1]);
  });

  it("zero symulacji zwraca zerowe wyniki", () => {
    const random = vi.spyOn(Math, "random");
    random.mockImplementation(() => 0.5);

    const r = simulateStrategy([[1, 2, 3]], 3, 1, 10, 0);
    expect(r).toEqual({ totalCost: 0, totalWins: 0, netReturn: 0, roi: 0, hitDistribution: [0, 0, 0, 0] });
  });
});
