import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Shield, Loader2 } from 'lucide-react';
import { usePermissions, type Permission } from '@/hooks/usePermissions';
import { useUserRole } from '@/hooks/useUserRole';
import { toast } from 'sonner';
import { auditSafe } from '@/features/shared/helpers/audit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const roles = [
  { name: 'super_admin' as const, label: 'Super Admin', description: 'Pełny dostęp do systemu. Zarządzanie ustawieniami globalnymi, użytkownikami i konfiguracją.' },
  { name: 'admin' as const, label: 'Admin', description: 'Zarządzanie użytkownikami i wybranymi sekcjami panelu administracyjnego.' },
  { name: 'user' as const, label: 'User', description: 'Dostęp do własnego konta i strefy użytkownika.' },
];

const categoryLabels: Record<string, string> = {
  users: 'Użytkownicy',
  groups: 'Grupy',
  audit: 'Audyt',
  settings: 'Ustawienia',
};

export default function AdminRolesPage() {
  const { permissions, loading, togglePermission, hasRolePermission } = usePermissions();
  const { isSuperAdmin } = useUserRole();

  const categories = [...new Set(permissions.map((p) => p.category))];

  const handleToggle = async (role: string, permId: string, current: boolean) => {
    if (role === 'super_admin') {
      toast.error('Nie można modyfikować uprawnień Super Admina');
      return;
    }
    try {
      await togglePermission(role, permId, !current);
      await auditSafe('settings.updated', { entityType: 'role_permissions', details: { role, permission_id: permId, enabled: !current } });
      toast.success('Uprawnienie zaktualizowane');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Błąd aktualizacji uprawnienia';
      toast.error('Błąd aktualizacji uprawnienia', { description: message });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Role i uprawnienia</h1>
        <p className="text-muted-foreground mt-1">Systemowe role RBAC z granularnymi uprawnieniami</p>
      </div>

      {/* Role cards */}
      <div className="grid gap-4">
        {roles.map((role) => (
          <Card key={role.name}>
            <CardHeader className="flex flex-row items-center gap-3 py-4">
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

      {/* Permissions matrix */}
      <Card>
        <CardHeader>
          <CardTitle>Matryca uprawnień</CardTitle>
          <CardDescription>
            Przypisz uprawnienia do ról. Super Admin zawsze ma pełny dostęp.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-6">
              {categories.map((cat) => (
                <div key={cat}>
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                    {categoryLabels[cat] || cat}
                  </h3>
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[40%]">Uprawnienie</TableHead>
                          {roles.map((r) => (
                            <TableHead key={r.name} className="text-center w-[20%]">
                              {r.label}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {permissions
                          .filter((p) => p.category === cat)
                          .map((perm) => (
                            <TableRow key={perm.id}>
                              <TableCell>
                                <div>
                                  <span className="font-medium text-sm">{perm.name}</span>
                                  <p className="text-xs text-muted-foreground">{perm.description}</p>
                                </div>
                              </TableCell>
                              {roles.map((role) => {
                                const checked = hasRolePermission(role.name, perm.id);
                                const disabled = role.name === 'super_admin' || !isSuperAdmin;
                                return (
                                  <TableCell key={role.name} className="text-center">
                                    <Checkbox
                                      checked={checked}
                                      disabled={disabled}
                                      onCheckedChange={() => handleToggle(role.name, perm.id, checked)}
                                    />
                                  </TableCell>
                                );
                              })}
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {!isSuperAdmin && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Tylko Super Admin może modyfikować przypisania uprawnień do ról.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
