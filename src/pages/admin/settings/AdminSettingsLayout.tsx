import { Outlet, useLocation } from "react-router-dom";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Badge } from "@/components/ui/badge";
import { getRouteMeta } from "@/features/routing/route-config";

const SETTINGS_GROUP_LABELS: Record<string, string> = {
  'Ogólne': 'Ogólne',
  'Bezpieczeństwo': 'Bezpieczeństwo',
  'Komunikacja': 'Komunikacja',
  'System': 'System',
  'Usługi': 'Usługi',
  'Integracje': 'Integracje',
  'Płatności': 'Płatności',
};

export default function AdminSettingsLayout() {
  const location = useLocation();
  const routeMeta = getRouteMeta(location.pathname);

  const navGroupLabel = routeMeta?.navGroup
    ? (SETTINGS_GROUP_LABELS[routeMeta.navGroup] ?? routeMeta.navGroup)
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ustawienia"
        description="Konfiguracja globalna aplikacji"
        actions={
          navGroupLabel ? (
            <div className="flex items-center gap-2">
              <Badge variant="outline">{navGroupLabel}</Badge>
              <Badge variant="secondary">{routeMeta?.label ?? ''}</Badge>
            </div>
          ) : undefined
        }
      />
      <Outlet />
    </div>
  );
}
