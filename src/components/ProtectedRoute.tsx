import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { useProfile } from "@/hooks/useProfile";
import { useMaintenanceMode } from "@/hooks/useMaintenanceMode";
import MaintenancePage from "@/pages/MaintenancePage";
import { Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { policyChanged, readSessionPolicy, type SessionPolicy } from "@/lib/sessionPolicy";
import MfaSetupCard from "@/components/MfaSetupCard";
import ConfirmRegistrationAge from "@/components/auth/ConfirmRegistrationAge";
import { shouldShowMaintenanceScreen } from "@/lib/maintenanceModeGuards";
import { getRequiredLegalAcceptanceState } from "@/lib/legalDocumentsApi";
import { useSystemModules } from "@/hooks/useSystemModules";
import { getRouteMeta } from "@/features/routing/route-config";
import { usePermissions } from "@/hooks/usePermissions";

type Props = {
  children: React.ReactNode;
  requireAdmin?: boolean;
};

export default function ProtectedRoute(props: Props) {
  const { user, session, loading, signOut } = useAuth();
  const token = session?.access_token;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ token: string; policy: SessionPolicy | null }>();
  const refresh = () => {
    // Po potwierdzeniu trzeba zaczekać na aktualną decyzję. Jeśli sesja
    // wciąż ma AAL1, ponownie pokaż formularz z pustym kodem.
    setResult(undefined);
    setRetry((n) => n + 1);
  };
  useEffect(() => {
    if (!user || !token) {
      setResult(undefined);
      return;
    }
    let active = true;
    let request = 0;
    const check = async () => {
      const current = ++request;
      const policy = await readSessionPolicy().catch(() => null);
      if (active && request === current) {
        setResult((previous) =>
          previous?.token === token &&
          previous.policy &&
          policy &&
          previous.policy.enabled === policy.enabled &&
          previous.policy.required === policy.required &&
          previous.policy.verified === policy.verified &&
          previous.policy.age_required === policy.age_required
            ? previous
            : { token, policy },
        );
      }
    };
    void check();
    window.addEventListener("focus", check);
    window.addEventListener(policyChanged, check);
    const timer = window.setInterval(check, 60000);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
      window.removeEventListener(policyChanged, check);
      window.clearInterval(timer);
    };
  }, [user, token, retry]);

  if (loading || (user && token && result?.token !== token))
    return <Loader2 className="mx-auto my-12 h-8 w-8 animate-spin" />;
  if (!user) return <Navigate to="/login" replace />;
  if (!result?.policy || !token)
    return (
      <div role="alert" className="p-6">
        Nie udało się sprawdzić ustawień uwierzytelniania.
        <button className="ml-3 underline" onClick={refresh}>
          Spróbuj ponownie
        </button>
        <Button variant="link" onClick={signOut}>
          Wyloguj się
        </Button>
      </div>
    );
  const { policy } = result;
  if (policy.age_required || (policy.required && !policy.verified)) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        {policy.age_required ? (
          <ConfirmRegistrationAge token={token} onConfirmed={refresh} />
        ) : (
          <MfaSetupCard policy={policy} onVerified={refresh} />
        )}
        <Button variant="outline" onClick={signOut}>
          Wyloguj się
        </Button>
      </main>
    );
  }
  return <AuthorizedRoute {...props} />;
}

// Dane profilu, uprawnienia i dokumenty są dostępne dopiero po weryfikacji.
function AuthorizedRoute({ children, requireAdmin = false }: Props) {
  const { user, loading: authLoading, signOut } = useAuth();
  const { roles, isAdmin, isSuperAdmin, loading: roleLoading } = useUserRole();
  const { profile, loading: profileLoading } = useProfile();
  const { maintenance, loading: maintenanceLoading } = useMaintenanceMode();
  const { moduleState, loading: modulesLoading } = useSystemModules();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const location = useLocation();
  const [legalReady, setLegalReady] = useState<string>();
  const subject = user?.id ?? "guest";
  const [legalAllowed, setLegalAllowed] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchLegalState = async () => {
      if (!user) {
        setLegalAllowed(false);
        setLegalReady(subject);
        return;
      }

      try {
        const state = await getRequiredLegalAcceptanceState(user.id);
        if (active) setLegalAllowed(state.missingDocuments.length === 0);
      } catch {
        if (active) setLegalAllowed(false);
      } finally {
        if (active) setLegalReady(subject);
      }
    };

    setLegalReady(undefined);
    fetchLegalState();
    return () => {
      active = false;
    };
  }, [user, subject]);

  if (
    authLoading ||
    roleLoading ||
    profileLoading ||
    maintenanceLoading ||
    modulesLoading ||
    permissionsLoading ||
    legalReady !== subject
  ) {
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

  if (!profile)
    return (
      <div role="alert" className="p-6">
        Nie udało się pobrać profilu.{" "}
        <Button variant="link" onClick={signOut}>
          Wyloguj się
        </Button>
      </div>
    );
  if (profile.account_status !== "active") {
    const accountStatusLabel =
      profile.account_status === "suspended"
        ? "zawieszone"
        : profile.account_status === "invited"
          ? "zaproszone"
          : "nieaktywne";

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-lg">
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              Konto jest ograniczone
            </div>
            <p className="text-sm text-muted-foreground">
              Twoje konto ma status <strong>{accountStatusLabel}</strong>. Skontaktuj się z administratorem.
            </p>
            <Button variant="outline" onClick={() => signOut()}>
              Wyloguj się
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (requireAdmin && !isAdmin) return <Navigate to="/dashboard" replace />;

  if (!legalAllowed && location.pathname !== "/legal/accept") {
    return <Navigate to="/legal/accept" replace state={{ from: location.pathname }} />;
  }

  if (!profile.onboarding_completed && location.pathname !== "/onboarding" && location.pathname !== "/legal/accept") {
    return <Navigate to="/onboarding" replace />;
  }

  const routeMeta = getRouteMeta(location.pathname);
  let moduleKeyForGating = routeMeta?.moduleKey;
  if (routeMeta && !moduleKeyForGating) {
    const segments = location.pathname.split("/");
    while (segments.length > 1) {
      segments.pop();
      const parentPath = segments.join("/") || "/";
      const parentMeta = getRouteMeta(parentPath);
      if (parentMeta?.moduleKey) {
        moduleKeyForGating = parentMeta.moduleKey;
        break;
      }
    }
  }
  if (moduleKeyForGating && moduleState[moduleKeyForGating] === false) {
    return <Navigate to={requireAdmin ? "/admin" : "/dashboard"} replace />;
  }

  if (routeMeta?.requiredPermissions?.length && !isSuperAdmin) {
    const permissionIdByCode = new Map(permissions.map((permission) => [permission.code, permission.id]));
    const hasRequiredPermissions = routeMeta.requiredPermissions.every((code) => {
      const permissionId = permissionIdByCode.get(code);
      return (
        !!permissionId &&
        rolePermissions.some((rp) => (roles as string[]).includes(rp.role) && rp.permission_id === permissionId)
      );
    });

    if (!hasRequiredPermissions) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Card className="w-full max-w-lg">
            <CardContent className="pt-6 space-y-4">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-5 w-5 text-destructive" />
                Brak uprawnień
              </div>
              <p className="text-sm text-muted-foreground">Nie masz wymaganych uprawnień do tej trasy.</p>
              <Button variant="outline" onClick={() => history.back()}>
                Wróć
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }
  }

  return <>{children}</>;
}
