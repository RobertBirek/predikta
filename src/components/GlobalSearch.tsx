import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUserRole } from '@/hooks/useUserRole';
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
  const { isAdmin } = useUserRole();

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

  const searchableRoutes = APP_ROUTES.filter((route) => route.searchable && (!route.requiresAdmin || isAdmin));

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
