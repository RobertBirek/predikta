import { useCallback, useEffect, useState } from "react";
import { getMaintenanceStatus, updateMaintenanceMode } from "@/lib/securitySettingsApi";

type MaintenanceData = {
  enabled: boolean;
  message?: string;
};

export function useMaintenanceMode() {
  const [maintenance, setMaintenance] = useState<MaintenanceData>({ enabled: false });
  const [loading, setLoading] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await getMaintenanceStatus();
      setMaintenance(data);
    } catch {
      setMaintenance({ enabled: false });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStatus();

    const intervalId = window.setInterval(() => {
      void fetchStatus();
    }, 5000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [fetchStatus]);

  const setMaintenanceMode = async (enabled: boolean, message?: string, pageContent?: Record<string, unknown>) => {
    const value: MaintenanceData & { page_content?: Record<string, unknown> } = { enabled, message: message || "" };
    if (pageContent) value.page_content = pageContent;
    try {
      await updateMaintenanceMode(enabled, message);
      setMaintenance(value);
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  return { maintenance, loading, setMaintenanceMode, refetch: fetchStatus };
}
