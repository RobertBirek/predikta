const games = [
  "lotto",
  "lotto_plus",
  "keno",
  "multi_multi",
  "szybkie_600",
  "mini_lotto",
  "eurojackpot",
  "ekstra_pensja",
  "ekstra_premia",
  "kaskada",
];
const methods = ["Losowy", "Pro", "Najczęstsze", "Najrzadsze", "Zrównoważony", "Anti-popular"];
type Metric = { name: string; checks: number; hits: number; baseline: number };
export type Snapshot = { day: string; rows: { day: string; key: string; strategies: Metric[] }[] };
export function dailyMessages(snapshot: Snapshot) {
  const summary = [];
  for (const key of games) {
    const samples = snapshot.rows.filter((r) => r.key === key);
    const today = samples.find((r) => r.day === snapshot.day);
    if (!today) continue;
    const scores = [];
    for (const name of methods) {
      const pair = (r: Snapshot["rows"][number]) => {
        const s = r.strategies.find((m) => m.name === name),
          control = r.strategies.find((m) => m.name === "Losowy");
        if (
          !s ||
          !control ||
          !Number.isSafeInteger(s.checks) ||
          s.checks <= 0 ||
          s.checks !== control.checks ||
          ![s.hits, control.hits].every((v) => Number.isSafeInteger(v) && v >= 0 && v <= s.checks * 20) ||
          !Number.isFinite(s.baseline)
        )
          return null;
        return { mean: s.hits / s.checks, diff: (s.hits - control.hits) / s.checks, n: s.checks, base: s.baseline };
      };
      const score = pair(today);
      if (!score) continue;
      const previous = samples
        .filter((r) => r.day < snapshot.day)
        .map(pair)
        .flatMap((v) => (v ? [v.diff] : []));
      const round = (n: number) => Number(n.toFixed(3));
      scores.push([name, score.n, round(score.mean), round(score.base), round(score.diff), previous.map(round)]);
    }
    if (scores.length) summary.push([key, scores]);
  }
  if (!summary.length) return null;
  return [
    {
      role: "system" as const,
      content:
        "Po polsku, zwykłym tekstem, do 110 słów. Opisz wyniki eksperymentu na wirtualnych zestawach. Porównaj średnie w obrębie gry. Oceń stabilność różnic na tle wcześniejszych dni i ewentualne nietypowe odchylenia. Przy małej próbie lub braku historii zaznacz brak podstaw do wniosków. Nie wymyślaj przyczyn, prognoz, liczb do gry, przewagi ani porad. Pro to nazwa strategii. Bez reklam, linków i zachęt. Format danych [gra, [[strategia, liczba rund, średnia trafień, wartość oczekiwana, różnica względem Losowego, wcześniejsze różnice dzienne z ostatnich 6 dni od najstarszej]]].",
    },
    { role: "user" as const, content: JSON.stringify(summary) },
  ];
}
