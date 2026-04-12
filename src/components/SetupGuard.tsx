import { Navigate, useLocation } from 'react-router-dom';
import { useSetupCheck } from '@/hooks/useSetupCheck';
import { Loader2 } from 'lucide-react';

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
