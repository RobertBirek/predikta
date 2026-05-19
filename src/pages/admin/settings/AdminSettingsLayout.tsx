import { Outlet, useLocation } from "react-router-dom";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Badge } from "@/components/ui/badge";

const SETTINGS_SECTIONS: Record<string, { label: string; group: string }> = {
  '/admin/settings/company': { label: 'Firma', group: 'Ogólne' },
  '/admin/settings/branding': { label: 'Branding', group: 'Ogólne' },
  '/admin/settings/auth': { label: 'Autoryzacja', group: 'Bezpieczeństwo' },
  '/admin/settings/registration': { label: 'Rejestracja', group: 'Bezpieczeństwo' },
  '/admin/settings/smtp': { label: 'SMTP', group: 'Komunikacja' },
  '/admin/settings/email-templates': { label: 'Szablony email', group: 'Komunikacja' },
  '/admin/settings/maintenance': { label: 'Konserwacja', group: 'System' },
  '/admin/settings/webhooks': { label: 'Webhooks', group: 'System' },
  '/admin/settings/database': { label: 'Baza danych', group: 'System' },
  '/admin/settings/widgetlab': { label: 'WidgetLab', group: 'Integracje' },
  '/admin/settings/ai/providers': { label: 'Providers', group: 'AI' },
};

export default function AdminSettingsLayout() {
  const location = useLocation();
  const section = SETTINGS_SECTIONS[location.pathname];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ustawienia"
        description="Konfiguracja globalna aplikacji"
        actions={
          section ? (
            <div className="flex items-center gap-2">
              <Badge variant="outline">{section.group}</Badge>
              <Badge variant="secondary">{section.label}</Badge>
            </div>
          ) : undefined
        }
      />
      <Outlet />
    </div>
  );
}
