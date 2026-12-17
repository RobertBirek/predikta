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
