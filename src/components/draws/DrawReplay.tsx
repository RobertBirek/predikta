import { useState, useCallback, useRef } from "react";
import { Play } from "lucide-react";

function Ball({ number, index, isSpecial }: { number: number; index: number; isSpecial?: boolean }) {
  return (
    <div
      className="ball-drop"
      style={{
        animationDelay: `${index * 0.5}s`,
        backgroundColor: isSpecial ? "#f59e0b" : "hsl(var(--primary))",
        color: "white",
      }}
    >
      {number}
    </div>
  );
}

export default function DrawReplay({ numbers, specialNumbers }: { numbers: number[]; specialNumbers?: number[] }) {
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totalBalls = numbers.length + (specialNumbers?.length ?? 0);
  const animationDuration = totalBalls * 0.5 + 1;

  const handleStart = useCallback(() => {
    setStarted(true);
    setFinished(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setFinished(true);
    }, animationDuration * 1000);
  }, [animationDuration]);

  if (!started) {
    return (
      <button onClick={handleStart} className="px-4 py-2 rounded border text-sm flex items-center gap-2 hover:bg-muted">
        <Play className="h-4 w-4" /> Odtwórz losowanie
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 min-h-[3rem]">
        {numbers.map((n, i) => (
          <Ball key={`m-${i}`} number={n} index={i} />
        ))}
        {specialNumbers?.map((n, i) => (
          <Ball key={`s-${i}`} number={n} index={numbers.length + i} isSpecial />
        ))}
      </div>
      {finished && (
        <button
          onClick={() => {
            setStarted(false);
            setFinished(false);
          }}
          className="text-sm text-primary hover:underline"
        >
          Odtwórz ponownie
        </button>
      )}
      <style>{`
        @keyframes ballDrop {
          0% { transform: translateY(-60px) scale(0.3); opacity: 0; }
          70% { transform: translateY(5px) scale(1.05); }
          100% { transform: translateY(0) scale(1); opacity: 1; }
        }
        .ball-drop {
          width: 2.5rem;
          height: 2.5rem;
          border-radius: 9999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 0.75rem;
          font-weight: 700;
          font-family: monospace;
          animation: ballDrop 0.6s ease-out forwards;
          opacity: 0;
        }
      `}</style>
    </div>
  );
}
