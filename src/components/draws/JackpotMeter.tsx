import { useMemo } from "react";

export default function JackpotMeter({
  current,
  max,
  label = "Poziom wartości",
}: {
  current: number | null;
  max: number;
  label?: string;
}) {
  const percent = useMemo(() => {
    if (current == null || max <= 0) return 0;
    return Math.min(100, Math.round((current / max) * 100));
  }, [current, max]);

  if (current == null) return null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-bold tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">Wartość przedstawiono względem przyjętego zakresu referencyjnego.</p>
    </div>
  );
}
