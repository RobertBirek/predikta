import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

type SettingsFieldProps = {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
};

export function SettingsField({ id, label, hint, children }: SettingsFieldProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
