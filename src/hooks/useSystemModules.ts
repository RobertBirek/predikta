import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type SystemModule = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  nav_section: 'user' | 'admin';
  route_path: string | null;
  is_enabled: boolean;
  is_core: boolean;
};

export function useSystemModules() {
  const [modules, setModules] = useState<SystemModule[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchModules = useCallback(async () => {
    const { data } = await (supabase
      .from('system_modules' as never)
      .select('id, key, name, description, nav_section, route_path, is_enabled, is_core')
      .order('sort_order', { ascending: true }) as unknown as Promise<{ data: SystemModule[] | null }>);

    setModules(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const moduleState = useMemo(() => {
    return modules.reduce<Record<string, boolean>>((acc, moduleRow) => {
      acc[moduleRow.key] = moduleRow.is_enabled;
      return acc;
    }, {});
  }, [modules]);

  return { modules, moduleState, loading, refetch: fetchModules };
}
