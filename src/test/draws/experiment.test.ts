import { expect, it } from "vitest";
import { rank, strategies, simulate, type LabDraw } from "@/features/domains/draws/experiment";
import { strategyMessages } from "../../../server/domains/draws/strategy";
const config = { pool: 49, size: 6 };
const history: LabDraw[] = Array.from({ length: 530 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 1, 1) - i * 86400000).toISOString(),
  numbers: [1, 2, 3, 4, 5, 6],
}));
it("does not train on the target or on subsequent results", () => {
  const a = simulate(config, history, 3);
  const b = simulate(
    config,
    history.map((r, i) => (i < 2 ? { ...r, numbers: [11, 12, 13, 14, 15, 16] } : r)),
    3,
  );
  expect(a[1].picks).toEqual(b[1].picks);
  expect(a[0].picks["Najczęstsze"]).toEqual([1, 2, 3, 4, 5, 6]);
  expect(a[0].picks["Najrzadsze"].every((x) => x > 6)).toBe(true);
  expect(a[0].picks["Zrównoważony"].filter((x) => x <= 6)).toHaveLength(3);
  expect(a[0].picks["Anti-popular"].every((x) => x >= 32)).toBe(true);
  expect(simulate(config, history.slice(0, 30), 1)).toEqual([]);
  expect(simulate(config, [history[0], ...history.slice(0, 30)], 1)).toEqual([]);
});
it.each([
  [24, 12],
  [32, 6],
  [35, 5],
  [42, 5],
  [49, 6],
  [50, 5],
  [70, 10],
  [80, 10],
])("valid ticket shape %i / %i", (pool, size) => {
  const picks = strategies({ pool, size }, history.slice(0, 30));
  expect(Object.keys(picks)).toHaveLength(pool - 31 >= size ? 6 : 5);
  for (const values of Object.values(picks)) {
    expect(new Set(values).size).toBe(size);
    expect(values.every((n) => n > 0 && n <= pool)).toBe(true);
  }
});
it("compares the same observations and excludes pending rounds", () => {
  const rows = simulate(config, history, 500);
  const all = rank(config, [...rows, { ...rows[0], draw: null }], [1, 2, 3, 4, 5, 6]);
  expect(all.every((r) => r.checks === 500)).toBe(true);
  expect(all.find((r) => r.name === "Własny")?.mean).toBe(6);
  expect(all[0].baseline).toBeCloseTo(36 / 49);
  expect(rank(config, rows, [1, 1, 2, 3, 4, 5])).toHaveLength(6);
  const stats = all.map(({ name, size, checks, sets, mean, baseline, peak }) => ({
    name,
    size,
    checks,
    sets,
    mean,
    baseline,
    peak,
  }));
  const req = { experiment: "history", consent_given: true, topic: "comparison", stats };
  expect(JSON.stringify(strategyMessages(req))).not.toContain("numbers");
  expect(() => strategyMessages({ ...req, consent_given: false })).toThrow();
  expect(() => strategyMessages({ ...req, stats: all })).toThrow();
});
