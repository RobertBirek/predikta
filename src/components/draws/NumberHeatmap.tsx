export default function NumberHeatmap({
  frequencies,
  min,
  max,
}: {
  frequencies: { number: number; count: number }[];
  min: number;
  max: number;
}) {
  const counts = new Map(frequencies.map(({ number, count }) => [number, count]));
  const cells = Array.from({ length: max - min + 1 }, (_, i) => ({
    number: min + i,
    count: counts.get(min + i) ?? 0,
  }));
  const low = Math.min(...cells.map((cell) => cell.count));
  const high = Math.max(...cells.map((cell) => cell.count));
  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Mapa wystąpień</span>
        <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
          {low}×
          {high !== low && (
            <>
              <span className="h-2 w-24 rounded-full bg-gradient-to-r from-primary/5 to-primary/40" />
              {high}×
            </>
          )}
        </span>
      </figcaption>
      <ol
        aria-label="Mapa wystąpień"
        className="grid gap-1.5 tabular-nums"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(4rem, 1fr))" }}
      >
        {cells.map(({ number, count }) => (
          <li key={number} className="relative isolate rounded-lg border bg-card py-2 text-center">
            <span
              aria-hidden
              className="absolute inset-0 -z-10 rounded-lg bg-primary"
              style={{ opacity: 0.05 + (0.35 * (count - low)) / Math.max(high - low, 1) }}
            />
            <strong className="block text-lg">{number}</strong> <span className="block text-xs">{count}×</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
