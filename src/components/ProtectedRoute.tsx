import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useProfile } from '@/hooks/useProfile';
import { useMaintenanceMode } from '@/hooks/useMaintenanceMode';
import MaintenancePage from '@/pages/MaintenancePage';
import { Loader2, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { shouldShowMaintenanceScreen } from '@/lib/maintenanceModeGuards';
import { getRequiredLegalAcceptanceState } from '@/lib/legalDocumentsApi';
import { useSystemModules } from '@/hooks/useSystemModules';
import { getRouteMeta } from '@/features/routing/route-config';

type Props = {
  children: React.ReactNode;
  requireAdmin?: boolean;
};

export default function ProtectedRoute({ children, requireAdmin = false }: Props) {
  const { user, loading: authLoading, signOut } = useAuth();
  const { isAdmin, loading: roleLoading } = useUserRole();
  const { profile, loading: profileLoading } = useProfile();
  const { maintenance, loading: maintenanceLoading } = useMaintenanceMode();
  const { moduleState, loading: modulesLoading } = useSystemModules();
  const location = useLocation();
  const [mfaReady, setMfaReady] = useState(false);
  const [mfaAllowed, setMfaAllowed] = useState(false);
  const [legalReady, setLegalReady] = useState(false);
  const [legalAllowed, setLegalAllowed] = useState(false);

  useEffect(() => {
    const fetchMfaState = async () => {
      if (!user) {
        setMfaReady(true);
        return;
      }

      const [{ data: settings }, { data: factors, error: factorErr }] = await Promise.all([
        supabase
          .from('app_settings')
          .select('key, value')
          .in('key', ['mfa_enforced_for_admins', 'mfa_enforced_for_all']),
        supabase.auth.mfa.listFactors(),
      ]);

      const map = new Map((settings || []).map((row) => [row.key, row.value]));
      const enforceAdmins = map.get('mfa_enforced_for_admins') === true || map.get('mfa_enforced_for_admins') === 'true';
      const enforceAll = map.get('mfa_enforced_for_all') === true || map.get('mfa_enforced_for_all') === 'true';
      const verifiedFactor = factorErr ? null : factors.totp.find((factor: { status: string }) => factor.status === 'verified');

      const mustHaveMfa = enforceAll || (enforceAdmins && isAdmin);
      setMfaAllowed(!mustHaveMfa || !!verifiedFactor);
      setMfaReady(true);
    };

    fetchMfaState();
  }, [isAdmin, user]);

  useEffect(() => {
    const fetchLegalState = async () => {
      if (!user) {
        setLegalAllowed(false);
        setLegalReady(true);
        return;
      }

      try {
        const state = await getRequiredLegalAcceptanceState(user.id);
        setLegalAllowed(state.missingDocuments.length === 0);
      } catch {
        setLegalAllowed(true);
      } finally {
        setLegalReady(true);
      }
    };

    setLegalReady(false);
    fetchLegalState();
  }, [user]);

  if (authLoading || roleLoading || profileLoading || maintenanceLoading || modulesLoading || !mfaReady || !legalReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (shouldShowMaintenanceScreen(maintenance.enabled, isAdmin)) {
    return <MaintenancePage message={maintenance.message} />;
  }

  if (profile && profile.account_status !== 'active') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-lg">
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-5 w-5 text-destructive" />Konto jest ograniczone</div>
            <p className="text-sm text-muted-foreground">
              Twoje konto ma status <strong>{profile.account_status === 'suspended' ? 'zawieszone' : 'nieaktywne'}</strong>. Skontaktuj się z administratorem.
            </p>
            <Button variant="outline" onClick={() => signOut()}>Wyloguj się</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!mfaAllowed && location.pathname !== '/profile' && location.pathname !== '/admin/profile') {
    return <Navigate to={requireAdmin ? '/admin/profile' : '/profile'} replace />;
  }

  if (!legalAllowed && location.pathname !== '/legal/accept') {
    return <Navigate to="/legal/accept" replace state={{ from: location.pathname }} />;
  }

  if (profile && !profile.onboarding_completed && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  if (requireAdmin && !isAdmin) return <Navigate to="/dashboard" replace />;

  // Całkowite wyłączenie pluginu: zablokuj bezpośredni dostęp do trasy wyłączonego modułu.
  const routeMeta = getRouteMeta(location.pathname);
  if (routeMeta?.moduleKey && moduleState[routeMeta.moduleKey] === false) {
    return <Navigate to={requireAdmin ? '/admin' : '/dashboard'} replace />;
  }

  return <>{children}</>;
}
