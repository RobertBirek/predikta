import { Navigate, useLocation } from 'react-router-dom';
import { useSetupCheck } from '@/hooks/useSetupCheck';
import { Loader2, ShieldAlert } from 'lucide-react';

type Props = { children: React.ReactNode };

export default function SetupGuard({ children }: Props) {
  const status = useSetupCheck();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="max-w-md rounded-lg border bg-card p-6 text-card-foreground shadow-sm">
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Nie można sprawdzić statusu konfiguracji
          </div>
          <p className="text-sm text-muted-foreground">Odśwież stronę albo sprawdź dostępność API bootstrap. Setup nie zostanie uruchomiony bez potwierdzonego statusu.</p>
        </div>
      </div>
    );
  }

  // If not initialized, force redirect to /setup (unless already there)
  if (status === 'not_initialized' && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }

  // If initialized, block access to /setup
  if (status === 'initialized' && location.pathname === '/setup') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
