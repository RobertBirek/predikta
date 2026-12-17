import { describe, it, expect } from "vitest";
import { ticketLimits, generateWheel } from "@/features/domains/draws/utils";
import { warsawMidnight } from "@/features/domains/draws/calendar";
import { validResult } from "../../../server/domains/draws/validation";

describe("integralność wyników", () => {
  it("rozróżnia liczby gracza, wynik i bonus Multi Multi", () => {
    const main = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(ticketLimits({ key: "multi_multi", main_numbers_count: 20 })).toEqual({ min: 1, max: 10 });
    expect(validResult("MultiMulti", main, [20])).toBe(true);
    expect(validResult("MultiMulti", main, [21])).toBe(false);
    expect(validResult("Keno", main, [])).toBe(true);
    expect(validResult("EuroJackpot", [1, 2, 3, 4, 5], [])).toBe(false);
    expect(validResult("EuroJackpot", [1, 2, 3, 4, 5], [1, 2])).toBe(true);
  });
  it("ogranicza pracę przed tworzeniem kombinacji", () => {
    expect(generateWheel(80, 20, 0)).toEqual([]);
    expect(generateWheel(80, 20, 1)).toHaveLength(1);
    expect(generateWheel(80, 20, 500)).toHaveLength(4);
  });
  it.each([
    ["2026-03-29", "2026-03-28T23"],
    ["2026-03-30", "2026-03-29T22"],
    ["2026-10-25", "2026-10-24T22"],
    ["2026-10-26", "2026-10-25T23"],
  ])("wyznacza początek %s w Warszawie", (day, utc) => {
    expect(warsawMidnight(new Date(day))).toBe(utc + ":00:00.000Z");
  });
});
