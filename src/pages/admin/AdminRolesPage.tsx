import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Shield } from 'lucide-react';

const roles = [
  { name: 'super_admin', label: 'Super Admin', description: 'Pełny dostęp do systemu. Zarządzanie ustawieniami globalnymi, użytkownikami i konfiguracją.' },
  { name: 'admin', label: 'Admin', description: 'Zarządzanie użytkownikami i wybranymi sekcjami panelu administracyjnego.' },
  { name: 'user', label: 'User', description: 'Dostęp do własnego konta i strefy użytkownika.' },
];

export default function AdminRolesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Role</h1>
        <p className="text-muted-foreground mt-1">Systemowe role RBAC</p>
      </div>

      <div className="grid gap-4">
        {roles.map((role) => (
          <Card key={role.name}>
            <CardHeader className="flex flex-row items-center gap-3">
              <Shield className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-lg">{role.label}</CardTitle>
                  <Badge variant="secondary">{role.name}</Badge>
                </div>
                <CardDescription>{role.description}</CardDescription>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">
            Role są zdefiniowane jako enum w bazie danych. Rozbudowa o granularne uprawnienia zostanie dodana w przyszłych etapach.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
