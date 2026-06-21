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
import { APP_SECTIONS, getAppSectionDefinition } from '@/features/routing/route-config';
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

  const routesBySection = APP_SECTIONS.map((section) => ({
    section,
    routes: searchableRoutes.filter((route) => route.section === section.key),
  })).filter((entry) => entry.routes.length > 0);

  const renderIcon = (Icon: React.ComponentType<{ className?: string }> | undefined) => {
    if (!Icon) return null;
    return <Icon className="mr-2 h-4 w-4" />;
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Szukaj stron i akcji... (Ctrl+K)" />
      <CommandList>
        <CommandEmpty>Brak wyników</CommandEmpty>
        {routesBySection.map(({ section, routes }) => (
          <CommandGroup key={section.key} heading={section.searchHeading}>
            {routes.map((route) => (
              <CommandItem key={route.path} onSelect={() => handleSelect(route.path)}>
                {renderIcon(route.icon)}
                {section.key === 'user'
                  ? route.label
                  : `${getAppSectionDefinition(section.key).label} — ${route.label}`}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
