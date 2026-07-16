import { Loader2 } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";

import { useAuth } from "@/contexts/AuthContext";
import { useMaintenanceMode } from "@/hooks/useMaintenanceMode";
import { useUserRole } from "@/hooks/useUserRole";
import { shouldShowMaintenanceForPath } from "@/lib/maintenanceModeGuards";
import MaintenancePage from "@/pages/MaintenancePage";

type Props = {
  children?: React.ReactNode;
};

export default function PublicMaintenanceGuard({ children }: Props) {
  const { loading: authLoading } = useAuth();
  const { isAdmin, loading: roleLoading } = useUserRole();
  const { maintenance, loading: maintenanceLoading } = useMaintenanceMode();
  const location = useLocation();

  if (authLoading || roleLoading || maintenanceLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (
    shouldShowMaintenanceForPath({
      maintenanceEnabled: maintenance.enabled,
      isAdmin,
      pathname: location.pathname,
    })
  ) {
    return <MaintenancePage message={maintenance.message} />;
  }

  return <>{children ?? <Outlet />}</>;
}
