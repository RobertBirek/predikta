import { useMemo, useState, useEffect, useCallback } from "react";
import { Play, Pause } from "lucide-react";

function getHeatColor(value: number, min: number, max: number): string {
  if (max === min) return "hsl(220, 60%, 70%)";
  const ratio = (value - min) / (max - min);
  const hue = 220 - ratio * 220;
  const sat = 50 + ratio * 30;
  const light = 70 - ratio * 20;
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

export default function NumberHeatmap({
  frequencies,
  min = 1,
  max = 49,
  columns = 7,
}: {
  frequencies: { number: number; count: number }[];
  min?: number;
  max?: number;
  columns?: number;
}) {
  const [animate, setAnimate] = useState(true);
  const [offset, setOffset] = useState(0);

  const { maxCount, freqMap } = useMemo(() => {
    const map = new Map(frequencies.map((f) => [f.number, f.count]));
    const max = Math.max(...frequencies.map((f) => f.count), 1);
    return { maxCount: max, freqMap: map };
  }, [frequencies]);

  const rotateWindow = useCallback(() => {
    setOffset((prev) => (prev + 1) % 30);
  }, []);

  useEffect(() => {
    if (!animate) return;
    const interval = setInterval(rotateWindow, 2000);
    return () => clearInterval(interval);
  }, [animate, rotateWindow]);

  const range = max - min + 1;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-sm">Heatmap liczb</h3>
        <button
          onClick={() => setAnimate(!animate)}
          className="p-1 rounded hover:bg-muted transition-colors"
          title={animate ? "Zatrzymaj" : "Odtwórz animację"}
        >
          {animate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
      </div>
      <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: range }, (_, i) => {
          const num = i + min;
          const count = freqMap.get(num) ?? 0;
          return (
            <div
              key={num}
              className="aspect-square rounded flex items-center justify-center text-[10px] font-mono font-bold transition-colors duration-500"
              style={{
                backgroundColor: getHeatColor(count, 0, maxCount),
                color: count > maxCount * 0.6 ? "white" : "hsl(220, 20%, 20%)",
                transitionDelay: animate ? `${((i + offset) % columns) * 20}ms` : "0ms",
              }}
              title={`${num}: ${count} wystąpień`}
            >
              {num}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>zimne</span>
        <div
          className="flex-1 h-2 rounded-full"
          style={{
            background: "linear-gradient(to right, hsl(220, 60%, 70%), hsl(0, 60%, 60%))",
          }}
        />
        <span>gorące</span>
      </div>
    </div>
  );
}
