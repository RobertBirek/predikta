import { useLocation, Link } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

const LABEL_MAP: Record<string, string> = {
  dashboard: 'Dashboard',
  profile: 'Profil',
  settings: 'Ustawienia',
  notifications: 'Powiadomienia',
  logs: 'Logi',
  about: 'O aplikacji',
  admin: 'Admin',
  users: 'Użytkownicy',
  groups: 'Grupy',
  roles: 'Role',
  'audit-log': 'Audit Log',
  branding: 'Branding',
  company: 'Firma',
  smtp: 'SMTP',
  'email-templates': 'Szablony email',
  auth: 'Autoryzacja',
  registration: 'Rejestracja',
};

export default function AppBreadcrumbs() {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);

  if (segments.length <= 1) return null;

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        {segments.map((seg, i) => {
          const href = '/' + segments.slice(0, i + 1).join('/');
          const label = LABEL_MAP[seg] || seg.charAt(0).toUpperCase() + seg.slice(1);
          const isLast = i === segments.length - 1;

          return (
            <BreadcrumbItem key={href}>
              {i > 0 && <BreadcrumbSeparator />}
              {isLast ? (
                <BreadcrumbPage>{label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link to={href}>{label}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
