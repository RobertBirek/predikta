import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { formatTokens, formatPln } from './format';

type ModelUsageBadgeProps = {
  inputTokens: number;
  outputTokens: number;
  costPln: number;
};

/** Compact in/out token counters plus PLN cost for a single model row. */
export function ModelUsageBadge({ inputTokens, outputTokens, costPln }: ModelUsageBadgeProps) {
  if (!inputTokens && !outputTokens && !costPln) {
    return <span className="text-xs text-muted-foreground">Brak zużycia</span>;
  }
  return (
    <div className="flex items-center gap-3 text-xs tabular-nums">
      <span className="inline-flex items-center gap-1 text-muted-foreground" title="Tokeny wejściowe">
        <ArrowDownToLine className="h-3 w-3" /> {formatTokens(inputTokens)}
      </span>
      <span className="inline-flex items-center gap-1 text-muted-foreground" title="Tokeny wyjściowe">
        <ArrowUpFromLine className="h-3 w-3" /> {formatTokens(outputTokens)}
      </span>
      <span className="font-medium">{formatPln(costPln)}</span>
    </div>
  );
}
