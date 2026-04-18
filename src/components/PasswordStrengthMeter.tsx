import { useMemo } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  password: string;
  className?: string;
};

type Strength = {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barClass: string;
  textClass: string;
};

function evaluateStrength(password: string): Strength {
  if (!password) {
    return { score: 0, label: '', barClass: 'bg-muted', textClass: 'text-muted-foreground' };
  }

  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  // Cap to 4 buckets
  const normalized = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;

  if (password.length < 6) {
    return { score: 1, label: 'Bardzo słabe', barClass: 'bg-destructive', textClass: 'text-destructive' };
  }

  switch (normalized) {
    case 0:
    case 1:
      return { score: 1, label: 'Słabe', barClass: 'bg-destructive', textClass: 'text-destructive' };
    case 2:
      return { score: 2, label: 'Średnie', barClass: 'bg-amber-500', textClass: 'text-amber-600 dark:text-amber-500' };
    case 3:
      return { score: 3, label: 'Dobre', barClass: 'bg-blue-500', textClass: 'text-blue-600 dark:text-blue-400' };
    case 4:
      return { score: 4, label: 'Silne', barClass: 'bg-emerald-500', textClass: 'text-emerald-600 dark:text-emerald-400' };
  }
}

export function PasswordStrengthMeter({ password, className }: Props) {
  const strength = useMemo(() => evaluateStrength(password), [password]);

  if (!password) return null;

  return (
    <div className={cn('space-y-1.5', className)} aria-live="polite">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              segment <= strength.score ? strength.barClass : 'bg-muted',
            )}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className={cn('font-medium', strength.textClass)}>{strength.label}</span>
        <span className="text-muted-foreground">
          Min. 8 znaków, duża i mała litera, cyfra, znak specjalny
        </span>
      </div>
    </div>
  );
}
