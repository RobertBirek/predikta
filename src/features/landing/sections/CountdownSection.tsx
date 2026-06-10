import { useState, useEffect } from 'react';

type CountdownContent = {
  headline?: string;
  description?: string;
  targetDate?: string;
  backgroundImage?: string;
  overlayColor?: string;
  endText?: string;
};

function useCountdown(target: string) {
  const [remaining, setRemaining] = useState<{ days: number; hours: number; minutes: number; seconds: number; expired: boolean }>({
    days: 0, hours: 0, minutes: 0, seconds: 0, expired: true,
  });

  useEffect(() => {
    const targetDate = new Date(target).getTime();
    if (isNaN(targetDate)) return;

    const tick = () => {
      const now = Date.now();
      const diff = targetDate - now;
      if (diff <= 0) {
        setRemaining({ days: 0, hours: 0, minutes: 0, seconds: 0, expired: true });
        return;
      }
      setRemaining({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((diff / (1000 * 60)) % 60),
        seconds: Math.floor((diff / 1000) % 60),
        expired: false,
      });
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [target]);

  return remaining;
}

function TimeBlock({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border bg-card/80 backdrop-blur px-6 py-4 min-w-[80px] shadow-sm">
      <span className="text-3xl font-bold tabular-nums">{String(value).padStart(2, '0')}</span>
      <span className="text-xs text-muted-foreground mt-1">{label}</span>
    </div>
  );
}

export default function CountdownSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as CountdownContent;
  const { days, hours, minutes, seconds, expired } = useCountdown(c.targetDate ?? '');

  return (
    <section className={`relative overflow-hidden py-24 ${className ?? ''}`}>
      {c.backgroundImage && (
        <div className="absolute inset-0">
          <img src={c.backgroundImage} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0" style={{ backgroundColor: c.overlayColor || 'rgba(0,0,0,0.5)' }} />
        </div>
      )}
      <div className="container relative z-10 mx-auto px-4 text-center">
        {c.headline && <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{c.headline}</h2>}
        {c.description && <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">{c.description}</p>}

        {expired ? (
          <p className="mt-10 text-xl font-semibold text-primary">{c.endText ?? 'Czas minął!'}</p>
        ) : (
          <div className="mt-10 flex items-center justify-center gap-4 flex-wrap">
            <TimeBlock value={days} label="dni" />
            <TimeBlock value={hours} label="godz" />
            <TimeBlock value={minutes} label="min" />
            <TimeBlock value={seconds} label="sek" />
          </div>
        )}
      </div>
    </section>
  );
}
