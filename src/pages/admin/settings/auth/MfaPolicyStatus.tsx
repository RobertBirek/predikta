import { Badge } from '@/components/ui/badge';

type MfaPolicyStatusProps = {
  mfaEnabled: boolean;
  enforceAdmins: boolean;
  enforceAll: boolean;
};

export function MfaPolicyStatus({ mfaEnabled, enforceAdmins, enforceAll }: MfaPolicyStatusProps) {
  let label: string;
  let variant: 'default' | 'secondary' | 'destructive' | 'outline' = 'secondary';

  if (!mfaEnabled) {
    label = 'Wyłączone';
    variant = 'secondary';
  } else if (enforceAll) {
    label = 'Wymagane dla wszystkich';
    variant = 'destructive';
  } else if (enforceAdmins) {
    label = 'Wymagane dla administratorów';
    variant = 'default';
  } else {
    label = 'Opcjonalne';
    variant = 'outline';
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Aktualna polityka:</span>
      <Badge variant={variant}>{label}</Badge>
    </div>
  );
}
