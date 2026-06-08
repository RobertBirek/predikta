import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isModuleBuildDisabled } from '@/config/modules';

export type SystemModule = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  nav_section: 'user' | 'admin';
  route_path: string | null;
  is_enabled: boolean;
  is_core: boolean;
  required_entitlement_key?: string | null;
};

export function useSystemModules() {
  const [modules, setModules] = useState<SystemModule[]>([]);
  const [activeEntitlementKeys, setActiveEntitlementKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const fetchModules = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const entitlementPromise = userData.user
      ? (supabase.rpc('get_active_entitlement_keys' as never, {
        _user_id: userData.user.id,
      } as never) as unknown as Promise<{ data: string[] | null }>)
      : Promise.resolve({ data: [] as string[] });

    const [{ data }, { data: entitlementKeys }] = await Promise.all([
      (supabase
      .from('system_modules' as never)
      .select('id, key, name, description, nav_section, route_path, is_enabled, is_core, required_entitlement_key')
      .order('sort_order', { ascending: true }) as unknown as Promise<{ data: SystemModule[] | null }>),
      entitlementPromise,
    ]);

    setModules(data || []);
    setActiveEntitlementKeys(new Set(entitlementKeys ?? []));
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const moduleState = useMemo(() => {
    return modules.reduce<Record<string, boolean>>((acc, moduleRow) => {
      acc[moduleRow.key] = !isModuleBuildDisabled(moduleRow.key)
        && moduleRow.is_enabled
        && (!moduleRow.required_entitlement_key || activeEntitlementKeys.has(moduleRow.required_entitlement_key));
      return acc;
    }, {});
  }, [activeEntitlementKeys, modules]);

  const buildDisabledKeys = useMemo(() => {
    return new Set(modules.filter((moduleRow) => isModuleBuildDisabled(moduleRow.key)).map((moduleRow) => moduleRow.key));
  }, [modules]);

  return { modules, moduleState, buildDisabledKeys, loading, refetch: fetchModules };
}
