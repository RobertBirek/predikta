import { useEffect, useState, useCallback } from 'react';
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
import {
  LayoutDashboard, User, Settings, Bell, ClipboardList, Info,
  Users, FolderOpen, Shield, FileText, Building2, Palette, Mail, Lock, UserPlus, Construction, Webhook,
} from 'lucide-react';

type NavItem = { label: string; href: string; icon: React.ElementType; admin?: boolean };

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Profil', href: '/profile', icon: User },
  { label: 'Ustawienia', href: '/settings', icon: Settings },
  { label: 'Powiadomienia', href: '/notifications', icon: Bell },
  { label: 'Logi aktywności', href: '/logs', icon: ClipboardList },
  { label: 'O aplikacji', href: '/about', icon: Info },
  // Admin
  { label: 'Admin — Dashboard', href: '/admin', icon: LayoutDashboard, admin: true },
  { label: 'Admin — Użytkownicy', href: '/admin/users', icon: Users, admin: true },
  { label: 'Admin — Grupy', href: '/admin/groups', icon: FolderOpen, admin: true },
  { label: 'Admin — Role', href: '/admin/roles', icon: Shield, admin: true },
  { label: 'Admin — Audit Log', href: '/admin/audit-log', icon: FileText, admin: true },
  { label: 'Admin — Firma', href: '/admin/settings/company', icon: Building2, admin: true },
  { label: 'Admin — Branding', href: '/admin/settings/branding', icon: Palette, admin: true },
  { label: 'Admin — SMTP', href: '/admin/settings/smtp', icon: Mail, admin: true },
  { label: 'Admin — Auth', href: '/admin/settings/auth', icon: Lock, admin: true },
  { label: 'Admin — Rejestracja', href: '/admin/settings/registration', icon: UserPlus, admin: true },
  { label: 'Admin — Konserwacja', href: '/admin/settings/maintenance', icon: Construction, admin: true },
  { label: 'Admin — Webhooks', href: '/admin/settings/webhooks', icon: Webhook, admin: true },
];

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { isAdmin } = useUserRole();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleSelect = useCallback((href: string) => {
    setOpen(false);
    navigate(href);
  }, [navigate]);

  const items = NAV_ITEMS.filter((i) => !i.admin || isAdmin);
  const userItems = items.filter((i) => !i.admin);
  const adminItems = items.filter((i) => i.admin);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Szukaj stron i akcji... (Ctrl+K)" />
      <CommandList>
        <CommandEmpty>Brak wyników</CommandEmpty>
        <CommandGroup heading="Nawigacja">
          {userItems.map((item) => (
            <CommandItem key={item.href} onSelect={() => handleSelect(item.href)}>
              <item.icon className="mr-2 h-4 w-4" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
        {adminItems.length > 0 && (
          <CommandGroup heading="Panel admina">
            {adminItems.map((item) => (
              <CommandItem key={item.href} onSelect={() => handleSelect(item.href)}>
                <item.icon className="mr-2 h-4 w-4" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
