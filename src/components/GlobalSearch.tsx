import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUserRole } from '@/hooks/useUserRole';
import { usePermissions } from '@/hooks/usePermissions';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { APP_ROUTES } from '@/features/routing/route-config';

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleSelect = useCallback((href: string) => {
    setOpen(false);
    navigate(href);
  }, [navigate]);

  const permissionIdByCode = new Map(permissions.map((permission) => [permission.code, permission.id]));
  const canAccessRoute = (route: (typeof APP_ROUTES)[number]) => {
    if (route.requiresAdmin && !isAdmin) return false;
    if (isSuperAdmin || permissionsLoading) return true;
    if (!route.requiredPermissions?.length) return true;
    return route.requiredPermissions.every((code) => {
      const permissionId = permissionIdByCode.get(code);
      return !!permissionId && rolePermissions.some((rp) => (roles as string[]).includes(rp.role) && rp.permission_id === permissionId);
    });
  };
  const searchableRoutes = APP_ROUTES.filter((route) => route.searchable && canAccessRoute(route));

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Szukaj stron i akcji... (Ctrl+K)" />
      <CommandList>
        <CommandEmpty>Brak wyników</CommandEmpty>
        <CommandGroup heading="Nawigacja">
          {searchableRoutes.map((route) => (
            <CommandItem key={route.path} onSelect={() => handleSelect(route.path)}>
              {route.icon && <route.icon className="mr-2 h-4 w-4" />}
              {route.section === 'admin' ? `Admin — ${route.label}` : route.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
