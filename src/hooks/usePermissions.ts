import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export type Permission = {
  id: string;
  code: string;
  name: string;
  description: string;
  category: string;
};

export type RolePermission = {
  role: string;
  permission_id: string;
};

export function usePermissions() {
  const { user } = useAuth();
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermission[]>([]);
  const [loading, setLoading] = useState(true);

  const fetch = async () => {
    setLoading(true);
    const [permRes, rpRes] = await Promise.all([
      supabase.from('permissions').select('*').order('category').order('code'),
      supabase.from('role_permissions').select('role, permission_id'),
    ]);
    if (permRes.data) setPermissions(permRes.data as Permission[]);
    if (rpRes.data) setRolePermissions(rpRes.data as RolePermission[]);
    setLoading(false);
  };

  useEffect(() => {
    if (user) fetch();
  }, [user]);

  const togglePermission = async (role: string, permissionId: string, enabled: boolean) => {
    if (enabled) {
      await supabase.from('role_permissions').insert({ role: role as any, permission_id: permissionId });
    } else {
      await supabase.from('role_permissions').delete().eq('role', role as any).eq('permission_id', permissionId);
    }
    await fetch();
  };

  const hasRolePermission = (role: string, permissionId: string) =>
    rolePermissions.some((rp) => rp.role === role && rp.permission_id === permissionId);

  return { permissions, rolePermissions, loading, togglePermission, hasRolePermission, refetch: fetch };
}
