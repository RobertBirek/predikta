import { Progress } from '@/components/ui/progress';
import { AlertTriangle } from 'lucide-react';

type Props = {
  used: number | null;
  budget: number;
  threshold: number;
  currency?: string;
  compact?: boolean;
};

export function BudgetUsageBar({ used, budget, threshold, currency = 'USD', compact }: Props) {
  if (!budget) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  if (used === null) return <span className="text-xs text-muted-foreground">Brak kursu {currency}/PLN</span>;
  const pct = Math.min(100, Math.round((used / budget) * 100));
  const exceeded = used >= budget;
  const warning = pct >= threshold;

  return (
    <div className={compact ? 'w-32 space-y-1' : 'space-y-1'}>
      <Progress
        value={Math.min(100, pct)}
        className={exceeded ? '[&>div]:bg-destructive' : warning ? '[&>div]:bg-amber-500' : ''}
      />
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>
          {used.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 6 })} / {budget.toFixed(2)}{' '}
          {currency}
        </span>
        <span className="flex items-center gap-1">
          {(warning || exceeded) && <AlertTriangle className="h-3 w-3 text-amber-500" />}
          {pct}%
        </span>
      </div>
    </div>
  );
}
