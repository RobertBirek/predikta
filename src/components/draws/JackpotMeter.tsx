import { useMemo } from "react";

function getColor(percent: number): string {
  if (percent >= 90) return "#ef4444";
  if (percent >= 70) return "#f97316";
  if (percent >= 50) return "#eab308";
  if (percent >= 30) return "#22c55e";
  return "#3b82f6";
}

export default function JackpotMeter({
  current,
  max,
  label = "Kumulacja",
}: {
  current: number | null;
  max: number;
  label?: string;
}) {
  const percent = useMemo(() => {
    if (current == null || max <= 0) return 0;
    return Math.min(100, Math.round((current / max) * 100));
  }, [current, max]);

  const color = useMemo(() => getColor(percent), [percent]);

  if (current == null) return null;

  const isFever = percent >= 80;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-bold" style={{ color }}>
          {percent}%
        </span>
      </div>
      <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700 ease-out"
          style={{ width: `${percent}%`, backgroundColor: color }}
        />
      </div>
      {isFever && (
        <div className="text-xs font-bold uppercase tracking-widest text-red-500 animate-pulse">
          🔥 GORĄCZKA KUMULACJI!
        </div>
      )}
    </div>
  );
}
