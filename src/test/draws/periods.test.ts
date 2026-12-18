import { expect, it } from "vitest";
import { comparePeriods } from "@/features/domains/draws/periods";
import { localAnswer } from "@/features/domains/draws/localReport";
it("dobiera liczby wyłącznie z przeszłości i porównuje strategie na tej samej próbie losowej", () => {
  const rows = [2, 2, 1, 1].map((n) => ({ main_numbers: [n] }));
  const run = (rule: "frequent" | "rare") => comparePeriods(rows, 1, 4, 1, 2, rule, 42)!;
  expect(run("frequent").trials.map((r) => r.hits)).toEqual([0, 0]);
  expect(run("frequent").trials.map((r) => r.random)).toEqual(run("rare").trials.map((r) => r.random));
  expect(run("frequent").cells[1]).toMatchObject({ previous: 0, count: 2, delta: 2, ago: 0 });
  expect(run("frequent").cells[2].ago).toEqual(-1);
  expect(comparePeriods(rows, 1, 4, 1, 3, "rare", 42)).toBeNull();
});
it("odpowiada na podstawie częstości bez prognozowania", () => {
  const r = {
    name: "Test",
    days: 7,
    first: "",
    last: "",
    total: 3,
    skipped: 0,
    available: 3,
    counts: [
      { number: 1, count: 3, ago: 0 },
      { number: 2, count: 0, ago: null },
    ],
  };
  expect(localAnswer(r, "Jak często występowała 1?")).toContain("3 z 3");
  expect(localAnswer(r, "Najrzadsze")).toContain("· 2.");
  expect(localAnswer(r, "Kiedy 2?")).toContain("Brak w próbce");
  expect(localAnswer(r, "Czy jutro padnie 1?")).toContain("Historia nie wskazuje");
});
