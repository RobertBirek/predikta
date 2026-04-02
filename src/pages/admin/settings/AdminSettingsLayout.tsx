import { NavLink as RouterNavLink, Outlet } from 'react-router-dom';
import { Building2, Palette, Shield, Mail, FileText, UserCog } from 'lucide-react';
import { cn } from '@/lib/utils';

const settingsNav = [
  { title: 'Firma', path: '/admin/settings/company', icon: Building2 },
  { title: 'Branding', path: '/admin/settings/branding', icon: Palette },
  { title: 'Autoryzacja', path: '/admin/settings/auth', icon: Shield },
  { title: 'Rejestracja', path: '/admin/settings/registration', icon: UserCog },
  { title: 'SMTP', path: '/admin/settings/smtp', icon: Mail },
  { title: 'Szablony email', path: '/admin/settings/email-templates', icon: FileText },
];

export default function AdminSettingsLayout() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Ustawienia</h1>
        <p className="text-muted-foreground mt-1">Konfiguracja globalna aplikacji</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        <nav className="flex md:flex-col gap-1 md:w-48 overflow-x-auto">
          {settingsNav.map((item) => (
            <RouterNavLink
              key={item.path}
              to={item.path}
              end
              className={({ isActive }) => cn(
                'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap',
                isActive ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.title}
            </RouterNavLink>
          ))}
        </nav>

        <div className="flex-1 min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
