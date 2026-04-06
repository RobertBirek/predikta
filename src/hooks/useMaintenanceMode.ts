import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

const MAINTENANCE_KEY = 'maintenance_mode';

type MaintenanceData = {
  enabled: boolean;
  message?: string;
};

export function useMaintenanceMode() {
  const [maintenance, setMaintenance] = useState<MaintenanceData>({ enabled: false });
  const [loading, setLoading] = useState(true);

  const fetchStatus = async () => {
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
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const setMaintenanceMode = async (enabled: boolean, message?: string) => {
    const value = { enabled, message: message || '' };
    const { error } = await supabase
      .from('app_settings')
      .upsert(
        { key: MAINTENANCE_KEY, value: value as any, description: 'Maintenance mode configuration' },
        { onConflict: 'key' }
      );
    if (!error) {
      setMaintenance(value);
    }
    return { error };
  };

  return { maintenance, loading, setMaintenanceMode, refetch: fetchStatus };
}
