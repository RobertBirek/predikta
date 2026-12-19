export type DayScore = {
  day: string;
  name: string;
  n: number;
  hits: number;
  random: number;
  known: number;
  cents: number;
};
export type Wallet = { today: string; days: DayScore[]; price: number | null; canPrice: boolean };
export function firstDay(today: string, length: number) {
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() - length + 1);
  return day.toISOString().slice(0, 10);
}
export function portfolio(data: Wallet, length: number, input: string) {
  const start = firstDay(data.today, length);
  const cost = /^\d{1,5}([.,]\d{1,2})?$/.test(input) ? Math.round(Number(input.replace(",", ".")) * 100) : 0;
  const rows = data.days
    .filter((d) => d.day >= start && d.day <= data.today)
    .sort((a, b) => a.day.localeCompare(b.day));
  return [...new Set(rows.map((r) => r.name))]
    .map((name) => {
      let hits = 0,
        random = 0,
        n = 0,
        known = 0,
        cents = 0;
      const trend = rows
        .filter((d) => d.name === name)
        .map((d) => {
          hits += d.hits;
          random += d.random;
          n += d.n;
          known += d.known;
          cents += d.cents;
          return { day: d.day, mean: hits / n, control: random / n };
        });
      const expense = cost * n;
      const complete = data.canPrice && known === n && Number.isSafeInteger(cents);
      const balance = complete && expense ? cents - expense : null;
      return {
        name,
        n,
        trend,
        mean: hits / n,
        delta: (hits - random) / n,
        expense,
        known,
        prize: complete ? cents : null,
        balance,
        roi: balance === null ? null : (100 * balance) / expense,
      };
    })
    .sort((a, b) => b.mean - a.mean || a.name.localeCompare(b.name, "pl"));
}
