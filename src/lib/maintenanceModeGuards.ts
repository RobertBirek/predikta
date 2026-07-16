const MAINTENANCE_ALLOWED_PATHS = ["/login", "/setup"];

type MaintenancePathGuardArgs = {
  maintenanceEnabled: boolean;
  isAdmin: boolean;
  pathname: string;
};

export function isMaintenanceAllowedPath(pathname: string): boolean {
  return MAINTENANCE_ALLOWED_PATHS.includes(pathname);
}

export function shouldShowMaintenanceForPath({
  maintenanceEnabled,
  isAdmin,
  pathname,
}: MaintenancePathGuardArgs): boolean {
  return maintenanceEnabled && !isAdmin && !isMaintenanceAllowedPath(pathname);
}

export function shouldShowMaintenanceScreen(maintenanceEnabled: boolean, isAdmin: boolean): boolean {
  return shouldShowMaintenanceForPath({ maintenanceEnabled, isAdmin, pathname: "/__protected__" });
}
