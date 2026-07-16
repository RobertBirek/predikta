import { describe, expect, it } from "vitest";

import {
  isMaintenanceAllowedPath,
  shouldShowMaintenanceForPath,
  shouldShowMaintenanceScreen,
} from "@/lib/maintenanceModeGuards";

describe("maintenanceModeGuards", () => {
  it("pozwala tylko na /login i /setup podczas maintenance dla gościa", () => {
    expect(isMaintenanceAllowedPath("/login")).toBe(true);
    expect(isMaintenanceAllowedPath("/setup")).toBe(true);
    expect(isMaintenanceAllowedPath("/register")).toBe(false);
    expect(isMaintenanceAllowedPath("/")).toBe(false);
  });

  it("pokazuje maintenance dla gościa na trasie publicznej", () => {
    expect(
      shouldShowMaintenanceForPath({
        maintenanceEnabled: true,
        isAdmin: false,
        pathname: "/",
      }),
    ).toBe(true);
  });

  it("nie pokazuje maintenance dla admina ani na dozwolonych ścieżkach", () => {
    expect(
      shouldShowMaintenanceForPath({
        maintenanceEnabled: true,
        isAdmin: true,
        pathname: "/",
      }),
    ).toBe(false);

    expect(
      shouldShowMaintenanceForPath({
        maintenanceEnabled: true,
        isAdmin: false,
        pathname: "/login",
      }),
    ).toBe(false);
  });

  it("zachowuje dotychczasową blokadę dla zalogowanego non-admina", () => {
    expect(shouldShowMaintenanceScreen(true, false)).toBe(true);
    expect(shouldShowMaintenanceScreen(true, true)).toBe(false);
  });
});
