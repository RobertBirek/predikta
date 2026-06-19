import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { updateMaintenanceMode } from '@/lib/securitySettingsApi';

const MAINTENANCE_KEY = 'maintenance_mode';

type MaintenanceData = {
  enabled: boolean;
  message?: string;
};

export function useMaintenanceMode() {
  const [maintenance, setMaintenance] = useState<MaintenanceData>({ enabled: false });
  const [loading, setLoading] = useState(true);

  const fetchStatus = useCallback(async () => {
    const { data } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', MAINTENANCE_KEY)
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      setMaintenance(data.value as unknown as MaintenanceData);
    } else {
      setMaintenance({ enabled: false });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStatus();

    const channel = supabase
      .channel('maintenance-mode-settings')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `key=eq.${MAINTENANCE_KEY}`,
        },
        () => {
          void fetchStatus();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchStatus]);

  const setMaintenanceMode = async (enabled: boolean, message?: string, pageContent?: Record<string, unknown>) => {
    const value: MaintenanceData & { page_content?: Record<string, unknown> } = { enabled, message: message || '' };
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
