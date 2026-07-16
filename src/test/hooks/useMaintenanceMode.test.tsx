import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMaintenanceMode } from "@/hooks/useMaintenanceMode";

const fetchMock = vi.fn();

vi.mock("@/lib/securitySettingsApi", async () => {
  const actual = await vi.importActual<typeof import("@/lib/securitySettingsApi")>("@/lib/securitySettingsApi");
  return {
    ...actual,
    updateMaintenanceMode: vi.fn(),
  };
});

describe("useMaintenanceMode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("pobiera status maintenance przez publiczny endpoint API", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ enabled: true, message: "Przerwa techniczna" }),
    });

    const { result } = renderHook(() => useMaintenanceMode());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/security/maintenance", expect.objectContaining({ method: "GET" }));
    expect(result.current.maintenance).toEqual({ enabled: true, message: "Przerwa techniczna" });
  });
});
