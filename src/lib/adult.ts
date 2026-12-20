export function isAdult(value: unknown, now = new Date()): boolean {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(now);
  return (
    `${date.getUTCFullYear() + 18}${value.slice(4)}` <= today &&
    date.getUTCFullYear() >= 1900 &&
    date.getUTCFullYear() <= Number(today.slice(0, 4)) - 18
  );
}
