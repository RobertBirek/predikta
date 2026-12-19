import { compareHalves } from "./halves";
export type PeriodReport = {
  name: string;
  days: number;
  available: number;
  first: string;
  last: string;
  total: number;
  skipped: number;
  trials?: { date: string; numbers: number[] }[];
  counts: { number: number; count: number; ago: number | null }[];
};
export function localAnswer(report: PeriodReport, query: string) {
  const q = query.toLocaleLowerCase("pl-PL");
  if (/przewid|progno|wygra|padn|obstaw|typowa|typuj|zagra|szans|następn|jutro|wybrać/.test(q))
    return "Historia nie wskazuje przyszłych wyników ani liczb do gry.";
  if (/połow|stars[z]|nowsz|zmieni|zmian/i.test(q)) {
    const halves = compareHalves(report.trials ?? [], report.counts.length);
    if (!halves) return "Potrzeba co najmniej dwóch losowań.";
    const changes = halves.changes.filter((c) => c.change !== 0).slice(0, 5);
    return (
      `Porównanie po ${halves.size} losowań w każdej części. ${halves.skipped ? "Pominięto środkowe losowanie. " : ""}` +
      (changes.length
        ? "Największe zmiany liczby wystąpień od starszej do nowszej części (do 5 liczb).\n" +
          changes.map((c) => `Liczba ${c.number} · ${c.older} → ${c.newer}`).join("\n")
        : "W obu częściach liczby wystąpiły równie często.")
    );
  }
  const ids = q.match(/\d+/g)?.map(Number);
  if (ids) {
    if (ids.length > 5 || ids.some((i) => i < 1 || i > report.counts.length))
      return "Podaj do pięciu liczb z puli głównej od 1 do " + report.counts.length + ".";
    if (report.trials && /razem|wspóln|jednocze|parę|para|pary/.test(q) && new Set(ids).size > 1) {
      const matches = report.trials.filter((r) => ids.every((n) => r.numbers.includes(n)));
      return (
        "Wspólne wystąpienia · " +
        matches.length +
        " z " +
        report.total +
        (matches.length
          ? ". Ostatnio · " + new Date(matches[0].date).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" })
          : "") +
        "."
      );
    }
    return ids
      .map((id) => {
        const c = report.counts[id - 1];
        return (
          "Liczba " +
          id +
          " · " +
          c.count +
          " z " +
          report.total +
          " losowań. " +
          (c.ago == null
            ? "Brak w próbce."
            : c.ago === 0
              ? "Obecna w ostatnim wyniku."
              : "Losowania od ostatniego wystąpienia · " + c.ago + ".")
        );
      })
      .join("\n");
  }
  if (/częst|rzad|raport|podsum|najwię|najmniej/.test(q)) {
    const rare = /rzad|najmniej/.test(q);
    const n = (rare ? Math.min : Math.max)(...report.counts.map((c) => c.count));
    return (
      (rare ? "Najrzadziej" : "Najczęściej") +
      " w badanej próbie · " +
      report.counts
        .filter((c) => c.count === n)
        .map((c) => c.number)
        .join(", ") +
      ". Liczba wystąpień każdej z tych liczb · " +
      n +
      " z " +
      report.total +
      "."
    );
  }
  return "Mogę podać częstotliwość i odstęp dla wskazanej liczby lub wskazać najczęstsze i najrzadsze liczby w tym okresie.";
}
