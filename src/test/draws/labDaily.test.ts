import { describe, it, expect } from "vitest";
import { dailyMessages } from "../../../supabase/functions/_shared/labDaily";
const day = "2026-12-19";
const sample = {
  day,
  key: "lotto",
  strategies: [
    { name: "Losowy", hits: 2, checks: 2, baseline: 0.73 },
    { name: "Pro", hits: 3, checks: 2, baseline: 0.73 },
  ],
};
describe("Dzienna analiza laboratorium", () => {
  it("wysyła tylko dozwolone agregaty i różnice z wcześniejszych dni", () => {
    const data = {
      ...sample,
      email: "private",
      strategies: [...sample.strategies, { ...sample.strategies[0], name: "private" }],
    };
    const messages = dailyMessages({ day, rows: [{ ...data, day: "2026-12-18" }, data, { ...data, key: "private" }] });
    expect(JSON.parse(messages![1].content)).toEqual([
      [
        "lotto",
        [
          ["Losowy", 2, 1, 0.73, 0, [0]],
          ["Pro", 2, 1.5, 0.73, 0.5, [0.5]],
        ],
      ],
    ]);
  });
  it("pomija puste dni i próbki bez kontroli", () => {
    expect(dailyMessages({ day, rows: [] })).toBeNull();
    expect(dailyMessages({ day, rows: [{ ...sample, strategies: sample.strategies.slice(1) }] })).toBeNull();
    expect(dailyMessages({ day, rows: [{ ...sample, day: "2026-12-18" }] })).toBeNull();
  });
});
