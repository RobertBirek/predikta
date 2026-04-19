export function shouldShowMaintenanceScreen(maintenanceEnabled: boolean, isAdmin: boolean): boolean {
  return maintenanceEnabled && !isAdmin;
}