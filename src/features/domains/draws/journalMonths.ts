import { warsawDate } from "./calendar";
import type { UserDrawJournalEntry } from "./types";

type Entry = Pick<UserDrawJournalEntry, "status" | "play_date" | "cost" | "win_amount">;
const monthLabel = new Intl.DateTimeFormat("pl-PL", { month: "short", year: "numeric", timeZone: "UTC" });

// Kalendarz raportu i portfel wykluczają szkice. Nie zgadujemy daty starszych wpisów.
export function journalMonths(entries: Entry[], today: string) {
  const [year, month] = today.split("-").map(Number);
  const buckets = Array.from({ length: 6 }, (_, index) => {
    const start = new Date(Date.UTC(year, month - 6 + index, 1));
    return { key: start.toISOString().slice(0, 7), label: monthLabel.format(start), costs: 0, wins: 0, count: 0 };
  });
  let undated = 0;
  for (const entry of entries) {
    if (entry.status === "draft") continue;
    if (!entry.play_date) {
      undated++;
      continue;
    }
    const key = warsawDate(new Date(entry.play_date)).slice(0, 7);
    const bucket = buckets.find((item) => item.key === key);
    if (!bucket) continue;
    bucket.costs += Math.round((entry.cost ?? 0) * 100);
    bucket.wins += Math.round((entry.win_amount ?? 0) * 100);
    bucket.count++;
  }
  const months = buckets.map(({ key, label, costs, wins, count }) => ({
    key,
    label,
    count,
    koszty: costs / 100,
    wygrane: wins / 100,
    bilans: (wins - costs) / 100,
  }));
  return { months, undated };
}
