import type { ReactNode } from 'react';
import { useUserRole } from '@/hooks/useUserRole';

type AppRole = 'super_admin' | 'admin' | 'user';

type PermissionGateProps = {
  children: ReactNode;
  fallback?: ReactNode;
  anyRole?: AppRole[];
  requireAdmin?: boolean;
};

export function PermissionGate({ children, fallback = null, anyRole, requireAdmin }: PermissionGateProps) {
  const { roles, isAdmin, loading } = useUserRole();

  if (loading) return null;

  const matchesRole = !anyRole || anyRole.some((role) => roles.includes(role));
  const matchesAdmin = !requireAdmin || isAdmin;

  if (!matchesRole || !matchesAdmin) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
