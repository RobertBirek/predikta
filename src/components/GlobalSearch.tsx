import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUserRole } from '@/hooks/useUserRole';
import { usePermissions } from '@/hooks/usePermissions';
import { useSystemModules } from '@/hooks/useSystemModules';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { getSearchableRoutes } from '@/features/routing/navigation-visibility';

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { permissions, rolePermissions, loading: permissionsLoading } = usePermissions();
  const { moduleState } = useSystemModules();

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

  if (permissionsLoading) return null;

  const searchableRoutes = getSearchableRoutes({
    isAdmin,
    isSuperAdmin,
    permissions,
    rolePermissions,
    roles,
    moduleState,
  });

  const adminRoutes = searchableRoutes.filter((r) => r.section === 'admin');
  const userRoutes = searchableRoutes.filter((r) => r.section === 'user');

  const renderIcon = (Icon: React.ComponentType<{ className?: string }> | undefined) => {
    if (!Icon) return null;
    return <Icon className="mr-2 h-4 w-4" />;
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Szukaj stron i akcji... (Ctrl+K)" />
      <CommandList>
        <CommandEmpty>Brak wyników</CommandEmpty>
        {userRoutes.length > 0 && (
          <CommandGroup heading="Strefa użytkownika">
            {userRoutes.map((route) => (
              <CommandItem key={route.path} onSelect={() => handleSelect(route.path)}>
                {renderIcon(route.icon)}
                {route.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {adminRoutes.length > 0 && (
          <CommandGroup heading="Administracja">
            {adminRoutes.map((route) => (
              <CommandItem key={route.path} onSelect={() => handleSelect(route.path)}>
                {renderIcon(route.icon)}
                Admin — {route.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
