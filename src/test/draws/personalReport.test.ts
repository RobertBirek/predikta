import { it, expect } from "vitest";
import { personalAnswer, personalReport, strategySummary } from "@/features/domains/draws/personalReport";
import { strategyMessages } from "../../../server/domains/draws/strategy";
import { strategyDestination } from "../../../supabase/functions/_shared/chat";
import { compareHalves } from "@/features/domains/draws/halves";
const game = {
  id: "g",
  key: "multi_multi",
  name: "Multi Multi",
  main_numbers_min: 1,
  main_numbers_max: 80,
  main_numbers_count: 20,
  special_numbers_min: null,
  special_numbers_max: null,
  special_numbers_count: 0,
};
const t = {
  game_id: "g",
  id: "private-ticket",
  generation_mode: "pro",
  main_numbers: [1, 2],
  special_numbers: [],
  created_at: "2026-01-02",
};
const trials = ["2026-01-04", "2026-01-03", "2026-01-02", "2026-01-01"].map((date, i) => ({
  date,
  numbers: Array.from({ length: 20 }, (_, j) => j + 1 + i),
}));
const report = personalReport(
  game,
  [t, { ...t, created_at: "2026-01-04" }, { ...t, main_numbers: [2, 2] }, { ...t, game_id: "x" }],
  trials,
);
it("excludes equal and earlier dates, other games, pending and duplicate picks", () => {
  expect(report).toMatchObject({
    waiting: 1,
    invalid: 2,
    checks: 2,
    stats: [{ mean: 1.5, baseline: 0.5, sets: 1, peak: 2 }],
  });
  expect(personalAnswer(report, "Porównaj strategie")).toMatch(/jeden tryb/);
  expect(personalAnswer(report, "Co zagrać jutro?")).toMatch(/nie da/);
});
it("separates sizes and strategies and pools comparisons", () => {
  const r = personalReport(
    game,
    [t, { ...t, created_at: "2026-01-03" }, { ...t, main_numbers: [1] }, { ...t, generation_mode: "hot" }],
    trials,
  );
  expect(r.stats).toHaveLength(3);
  expect(r.stats[0].mean).toBeCloseTo(5 / 3);
  expect(r.stats[1].baseline).toBe(0.25);
  expect(personalAnswer(r, "najwięcej trafień")).toContain("Trafione liczby");
});
it("requires explicit consent and rejects raw tickets and extra fields", () => {
  const body = { days: 7, stats: strategySummary(report), topic: "sample", consent_given: true };
  const msg = JSON.stringify(strategyMessages(body));
  for (const field of ["private-ticket", "2026-01", "numbers", "user_id"]) expect(msg).not.toContain(field);
  for (const bad of [
    { ...body, consent_given: false },
    { ...body, question: "test" },
    { ...body, stats: report.rows },
    { ...body, stats: [{ ...body.stats[0], numbers: [1, 2] }] },
    { ...body, stats: [{ ...body.stats[0], name: "custom" }] },
  ])
    expect(() => strategyMessages(bad)).toThrow();
});
it("allows only the approved destination, including for fallback", () => {
  const provider = { provider_type: "openai_compatible", base_url: "https://api.deepseek.com/v1" };
  expect(strategyDestination(provider)).toBe(true);
  for (const url of [
    "https://api.deepseek.com.example",
    "https://other.example",
    "https://api.deepseek.com/other",
    "http://api.deepseek.com",
  ])
    expect(strategyDestination({ ...provider, base_url: url })).toBe(false);
});
it("compares equal halves with a neutral middle and no raw data", () => {
  const h = compareHalves(trials.slice(0, 3), 80);
  expect(h).toMatchObject({ size: 1, skipped: 1 });
  expect(h?.changes.find((c) => c.number === 2)).toMatchObject({ older: 0, newer: 1 });
  expect(compareHalves(trials.slice(0, 1), 80)).toBeNull();
});
