import { expect, it } from "vitest";
import { simulate, type LabData } from "@/features/domains/draws/experiment";
import { pairedRounds } from "@/features/domains/draws/pairedRounds";
const config = { pool: 49, size: 6 };
const history = Array.from({ length: 40 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 1, 1) - i * 86400000).toISOString(),
  numbers: [1, 2, 3, 4, 5, 6],
}));
const runs = simulate(config, history, 10);
const data: LabData = { config, history, live: [{ ...runs[0], draw: null }, runs[5], runs[1]] };
it("pairs by instant, not position, ignores pending and applies the limit to newest settlements", () => {
  const r = pairedRounds(data, 1);
  expect(r.checked).toBe(1);
  expect(r.rows[0].matches[0].date).toBe(history[1].date);
  expect(pairedRounds(data, 30).rows.every((row) => row.identical === 2 && row.difference === 0)).toBe(true);
});
it("distinguishes changed sets from different ordering and reports signed differences", () => {
  const live = [
    { ...runs[0], picks: { ...runs[0].picks, Najczęstsze: [7, 8, 9, 10, 11, 12] } },
    { ...runs[1], picks: { ...runs[1].picks, Najczęstsze: [6, 5, 4, 3, 2, 1] } },
  ];
  expect(pairedRounds({ ...data, live }, 30).rows.find((r) => r.name === "Najczęstsze")).toMatchObject({
    identical: 1,
    actual: 3,
    replay: 6,
    difference: -3,
  });
});
it("excludes duplicate, missing, late, malformed and conflicting records", () => {
  for (const live of [
    [runs[0], runs[0]],
    [{ ...runs[0], saved: history[0].date }],
    [{ ...runs[0], picks: {} }],
    [{ ...runs[0], draw: { ...history[0], numbers: [7, 8, 9, 10, 11, 12] } }],
    [{ ...runs[0], draw: history[39] }],
  ]) {
    expect(pairedRounds({ ...data, live }, 30).matched).toBe(0);
  }
  expect(pairedRounds({ ...data, history: [history[1], ...history] }, 30).matched).toBe(1);
});
