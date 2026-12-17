import type { LottoApiGameType } from "./lotto-openapi";

// Wynik losowania ma inną liczebność niż kupon w Keno i Multi Multi.
const resultRules: Partial<Record<LottoApiGameType, [number, number, number, number]>> = {
  Lotto: [6, 49, 0, 0],
  LottoPlus: [6, 49, 0, 0],
  EkstraPensja: [5, 35, 1, 4],
  EkstraPremia: [5, 35, 1, 4],
  MiniLotto: [5, 42, 0, 0],
  Kaskada: [12, 24, 0, 0],
  EuroJackpot: [5, 50, 2, 12],
  Keno: [20, 70, 0, 0],
  MultiMulti: [20, 80, 1, 80],
  Szybkie600: [6, 32, 0, 0],
};

export function validPool(numbers: unknown, count: number, max: number): numbers is number[] {
  return (
    Array.isArray(numbers) &&
    numbers.length === count &&
    new Set(numbers).size === count &&
    numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= max)
  );
}

export function validResult(game: LottoApiGameType, main: unknown, extra: unknown): boolean {
  const rule = resultRules[game];
  return (
    !!rule &&
    validPool(main, rule[0], rule[1]) &&
    validPool(extra, rule[2], rule[3]) &&
    (game !== "MultiMulti" || main.includes(extra[0]))
  );
}
