import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
};

export function ErrorState({
  title = 'Wystąpił błąd',
  description = 'Nie udało się pobrać danych. Spróbuj ponownie za chwilę.',
  action,
}: ErrorStateProps) {
  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
      <AlertTriangle className="mx-auto mb-3 h-5 w-5 text-destructive" />
      <p className="font-medium text-destructive">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
