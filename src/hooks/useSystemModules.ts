import { useEffect, useMemo, useState } from 'react';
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

  useEffect(() => {
    const fetchModules = async () => {
      const { data } = await (supabase
        .from('system_modules' as any)
        .select('id, key, name, description, nav_section, route_path, is_enabled, is_core')
        .order('sort_order', { ascending: true }) as any);

      setModules((data as SystemModule[]) || []);
      setLoading(false);
    };

    fetchModules();
  }, []);

  const moduleState = useMemo(() => {
    return modules.reduce<Record<string, boolean>>((acc, moduleRow) => {
      acc[moduleRow.key] = moduleRow.is_enabled;
      return acc;
    }, {});
  }, [modules]);

  return { modules, moduleState, loading };
}
