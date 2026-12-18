export type PeriodReport = {
  name: string;
  days: number;
  available: number;
  first: string;
  last: string;
  total: number;
  skipped: number;
  counts: { number: number; count: number; ago: number | null }[];
};
export function localAnswer(report: PeriodReport, query: string) {
  const q = query.toLocaleLowerCase("pl-PL");
  if (/przewid|progno|wygra|padn|obstaw|typowa|typuj|zagra|szans|następn|jutro|wybrać/.test(q))
    return "Historia nie wskazuje przyszłych wyników ani liczb do gry.";
  const ids = q.match(/\d+/g)?.map(Number);
  if (ids) {
    if (ids.length > 5 || ids.some((i) => i < 1 || i > report.counts.length))
      return "Podaj do pięciu liczb z puli głównej od 1 do " + report.counts.length + ".";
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
