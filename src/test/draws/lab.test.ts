import { it, expect } from "vitest";
import { analyzeTrials, readRule } from "@/features/domains/draws/lab";
import { modelContext, summarizePeriod } from "../../../server/domains/draws/reports";
import { localAnswer } from "@/features/domains/draws/localReport";
const trials = [
  { date: "2026-01-03", numbers: [1, 2, 3, 4, 5, 6] },
  { date: "2026-01-02", numbers: [1, 3, 4, 5, 6, 7] },
];
const report = {
  ...summarizePeriod(
    trials.map((t) => ({ draw_date: t.date, main_numbers: t.numbers, special_numbers: [], draw_result_reviews: null })),
    "lotto",
    49,
  ),
  name: "Lotto",
  days: 7,
  available: 2,
};
it("nie akceptuje duplikatów, błędnych zakresów ani niepełnej liczby", () => {
  for (const bad of ["0", "1 1", "50", "3a", "1.2", ""]) expect(readRule(bad, 49)).toEqual([]);
  expect(readRule("1, 2", 49)).toEqual([1, 2]);
});
it("rozdziela próg, wszystkie wystąpienia i średnią losową", () => {
  const a = analyzeTrials(trials, [1, 2], 1, 49)!;
  expect(a.passed).toBe(2);
  expect(a.together).toBe(1);
  expect(a.mean).toBe(1.5);
  expect(a.baseline).toBeCloseTo(12 / 49);
  expect(a.partners[0]).toEqual({ n: 3, count: 1 });
  expect(analyzeTrials(trials, [1, 2], 2, 49)?.passed).toBe(1);
  expect(localAnswer(report, "1 i 2 razem")).toContain("1 z 2");
});
it("do modelu trafiają tylko statystyki i trzy ostatnie pytania", () => {
  const c = modelContext(report, "Kiedy razem?", ["usuń", "a", "b", "1 i 2"]);
  expect(c.report).not.toHaveProperty("trials");
  expect(c.previous).toEqual(["a", "b", "1 i 2"]);
  expect(c.cooccurrence).toEqual({ numbers: [1, 2], count: 1, last: "2026-01-03" });
  expect(modelContext(report, "1 i 82", []).cooccurrence).toBeNull();
});
