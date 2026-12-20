const warsaw = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" });
export function warsawDate(date: Date) {
  return warsaw.format(date);
}

// O północy w Warszawie obowiązuje jeszcze przesunięcie z poprzedniego wieczoru.
export function warsawMidnight(day: Date) {
  const utc = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", hour: "2-digit", hourCycle: "h23" });
  return new Date(utc - Number(hour.format(utc)) * 3600000).toISOString();
}

const dayOptions = { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" } as const;
const day = new Intl.DateTimeFormat("pl-PL", dayOptions);
const moment = new Intl.DateTimeFormat("pl-PL", { ...dayOptions, hour: "2-digit", minute: "2-digit" });

export function formatDrawDay(value: string, withTime = false) {
  const calendarDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (calendarDay) return [calendarDay[3], calendarDay[2], calendarDay[1]].join(".");
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? (withTime ? moment : day).format(date) : "—";
}
