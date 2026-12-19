// Inputs are sorted newest first. Exclude the middle draw for equal sample sizes.
export function compareHalves(rows: { numbers: number[] }[], pool: number) {
  const size = Math.floor(rows.length / 2);
  if (!size) return null;
  const counts = Array.from({ length: pool }, (_, i) => ({ number: i + 1, older: 0, newer: 0 }));
  for (let i = 0; i < size; i++) {
    for (const n of rows[i].numbers) counts[n - 1].newer++;
    for (const n of rows[rows.length - 1 - i].numbers) counts[n - 1].older++;
  }
  const changes = counts
    .map((c) => ({ ...c, change: c.newer - c.older }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.number - b.number);
  return { size, skipped: rows.length % 2, changes };
}
