import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';

export function TabErrorBadge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <Badge
      variant="destructive"
      className="ml-1.5 h-4 min-w-4 justify-center rounded-full px-1 text-[10px] leading-none"
      aria-label={`Liczba błędów: ${count}`}
    >
      {count}
    </Badge>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border p-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch checked={value} onCheckedChange={onChange} />
    </div>
  );
}
