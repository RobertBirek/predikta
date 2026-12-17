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
import { usePermissions } from '@/hooks/usePermissions';

type Props = {
  children: React.ReactNode;
  requireAdmin?: boolean;
};

export default function ProtectedRoute({ children, requireAdmin = false }: Props) {
  const { user, loading: authLoading, signOut } = useAuth();
  const { roles, isAdmin, isSuperAdmin, loading: roleLoading } = useUserRole();
  const { profile, loading: profileLoading } = useProfile();
  const { maintenance, loading: maintenanceLoading } = useMaintenanceMode();
  const { moduleState, loading: modulesLoading } = useSystemModules();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
  const [mfaError,setMfaError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [mfaReady, setMfaReady] = useState(false);
  const [mfaAllowed, setMfaAllowed] = useState(false);
  const [legalReady, setLegalReady] = useState(false);
  const [legalAllowed, setLegalAllowed] = useState(false);

  useEffect(() => {
    let active=true;
    setMfaReady(false);
    setMfaAllowed(false);
    setMfaError(false);
    const fetchMfaState = async () => {
      if (!user) {
        setMfaReady(true);
        return;
      }

      const mfaApi = supabase.auth.mfa as typeof supabase.auth.mfa & {
        getAuthenticatorAssuranceLevel?: () => Promise<{ data: { currentLevel?: string | null; nextLevel?: string | null } | null; error: unknown }>;
      };
      const [{ data: settings,error:settingsError }, { data: factors, error: factorErr }, assurance] = await Promise.all([
        supabase
          .from('app_settings')
          .select('key, value')
          .in('key', ['mfa_enforced_for_admins', 'mfa_enforced_for_all']),
        supabase.auth.mfa.listFactors(),
        mfaApi.getAuthenticatorAssuranceLevel?.() ?? Promise.resolve({ data: null, error: null }),
      ]);

      if (!active) return;
      if (settingsError || factorErr || assurance.error || !settings) throw new Error("MFA");
      const map = new Map((settings || []).map((row) => [row.key, row.value]));
      const enforceAdmins = map.get('mfa_enforced_for_admins') === true || map.get('mfa_enforced_for_admins') === 'true';
      const enforceAll = map.get('mfa_enforced_for_all') === true || map.get('mfa_enforced_for_all') === 'true';
      const verifiedFactor = factorErr ? null : factors.totp.find((factor: { status: string }) => factor.status === 'verified');

      const mustHaveMfa = enforceAll || (enforceAdmins && isAdmin);
      const currentLevel = assurance.data?.currentLevel ?? null;
      setMfaAllowed(!mustHaveMfa || (!!verifiedFactor && currentLevel === 'aal2'));
      setMfaReady(true);
    };

    void fetchMfaState().catch(()=>{
      if(active) setMfaError(true);
    });
    return ()=>{active=false;};
  }, [isAdmin, user,retry]);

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
        setLegalAllowed(false);
      } finally {
        setLegalReady(true);
      }
    };

    setLegalReady(false);
    fetchLegalState();
  }, [user]);

  if(mfaError && user) return <div role="alert" className="p-6">
    Nie udało się sprawdzić ustawień uwierzytelniania.
    <button className="ml-3 underline" onClick={()=>setRetry(n=>n+1)}>Spróbuj ponownie</button>
  </div>;
  if (authLoading || roleLoading || profileLoading || maintenanceLoading || modulesLoading || permissionsLoading || !mfaReady || !legalReady) {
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
    const accountStatusLabel = profile.account_status === 'suspended'
      ? 'zawieszone'
      : profile.account_status === 'invited'
        ? 'zaproszone'
        : 'nieaktywne';

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-lg">
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-5 w-5 text-destructive" />Konto jest ograniczone</div>
            <p className="text-sm text-muted-foreground">
              Twoje konto ma status <strong>{accountStatusLabel}</strong>. Skontaktuj się z administratorem.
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

  const routeMeta = getRouteMeta(location.pathname);
  let moduleKeyForGating = routeMeta?.moduleKey;
  if (routeMeta && !moduleKeyForGating) {
    const segments = location.pathname.split('/');
    while (segments.length > 1) {
      segments.pop();
      const parentPath = segments.join('/') || '/';
      const parentMeta = getRouteMeta(parentPath);
      if (parentMeta?.moduleKey) {
        moduleKeyForGating = parentMeta.moduleKey;
        break;
      }
    }
  }
  if (moduleKeyForGating && moduleState[moduleKeyForGating] === false) {
    return <Navigate to={requireAdmin ? '/admin' : '/dashboard'} replace />;
  }

  if (routeMeta?.requiredPermissions?.length && !isSuperAdmin) {
    const permissionIdByCode = new Map(permissions.map((permission) => [permission.code, permission.id]));
    const hasRequiredPermissions = routeMeta.requiredPermissions.every((code) => {
      const permissionId = permissionIdByCode.get(code);
      return !!permissionId && rolePermissions.some((rp) => (roles as string[]).includes(rp.role) && rp.permission_id === permissionId);
    });

    if (!hasRequiredPermissions) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Card className="w-full max-w-lg">
            <CardContent className="pt-6 space-y-4">
              <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-5 w-5 text-destructive" />Brak uprawnień</div>
              <p className="text-sm text-muted-foreground">Nie masz wymaganych uprawnień do tej trasy.</p>
              <Button variant="outline" onClick={() => history.back()}>Wróć</Button>
            </CardContent>
          </Card>
        </div>
      );
    }
  }

  return <>{children}</>;
}
