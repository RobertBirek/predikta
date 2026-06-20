import { Badge } from '@/components/ui/badge';

type StatusVariant = 'account' | 'webhook' | 'maintenance' | 'active';

type StatusBadgeProps = {
  status: string;
  variant: StatusVariant;
};

const STATUS_CONFIG: Record<StatusVariant, Record<string, { label: string; badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline' }>> = {
  account: {
    active: { label: 'Aktywny', badgeVariant: 'default' },
    inactive: { label: 'Nieaktywny', badgeVariant: 'secondary' },
    suspended: { label: 'Zawieszony', badgeVariant: 'destructive' },
    invited: { label: 'Zaproszony', badgeVariant: 'outline' },
    deleted: { label: 'Usunięty', badgeVariant: 'destructive' },
  },
  webhook: {
    active: { label: 'Aktywny', badgeVariant: 'default' },
    inactive: { label: 'Nieaktywny', badgeVariant: 'secondary' },
    healthy: { label: 'Działa poprawnie', badgeVariant: 'default' },
    failing: { label: 'Błędy dostarczenia', badgeVariant: 'destructive' },
  },
  maintenance: {
    enabled: { label: 'Włączony', badgeVariant: 'destructive' },
    disabled: { label: 'Wyłączony', badgeVariant: 'secondary' },
  },
  active: {
    true: { label: 'Aktywny', badgeVariant: 'default' },
    active: { label: 'Aktywny', badgeVariant: 'default' },
    false: { label: 'Nieaktywny', badgeVariant: 'secondary' },
    inactive: { label: 'Nieaktywny', badgeVariant: 'secondary' },
  },
};

export function StatusBadge({ status, variant }: StatusBadgeProps) {
  const normalizedStatus = status.toLowerCase();
  const config = STATUS_CONFIG[variant][normalizedStatus] ?? {
    label: normalizedStatus,
    badgeVariant: 'outline' as const,
  };

  return <Badge variant={config.badgeVariant}>{config.label}</Badge>;
}
