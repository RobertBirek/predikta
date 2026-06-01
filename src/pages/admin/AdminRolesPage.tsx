import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Shield, AlertTriangle } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import { useUserRole } from '@/hooks/useUserRole';
import { notify } from '@/features/shared/helpers/messages';
import { auditSafe } from '@/features/shared/helpers/audit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';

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

  const [confirmAction, setConfirmAction] = useState<{
    role: string;
    permId: string;
    permName: string;
    current: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = [...new Set(permissions.map((p) => p.category))];

  const handleToggle = (role: string, permId: string, permName: string, current: boolean) => {
    if (role === 'super_admin') {
      notify.error('Nie można modyfikować uprawnień Super Admina');
      return;
    }
    setConfirmAction({ role, permId, permName, current });
  };

  const executeToggle = async () => {
    if (!confirmAction) return;
    const { role, permId, current } = confirmAction;
    setSaving(true);
    try {
      await togglePermission(role, permId, !current);
      await auditSafe('settings.updated', { entityType: 'role_permissions', details: { role, permission_id: permId, enabled: !current } });
      notify.success('Uprawnienie zaktualizowane');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Błąd aktualizacji uprawnienia';
      notify.error('Błąd aktualizacji uprawnienia', message);
    }
    setSaving(false);
    setConfirmAction(null);
  };

  if (loading) {
    return <LoadingState title="Ładowanie ról i uprawnień" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Role i uprawnienia"
        description="Systemowe role RBAC z granularnymi uprawnieniami"
      />

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Zmiany uprawnień działają natychmiast</p>
            <p className="text-xs mt-0.5 opacity-80">Odebranie uprawnienia roli wpływa na wszystkich użytkowników z tą rolą. Sprawdź skutki przed zmianą.</p>
          </div>
        </div>
      </div>

      {/* Role cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {roles.map((role) => (
          <Card key={role.name}>
            <CardHeader className="flex flex-row items-start gap-3 pb-3">
              <Shield className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">{role.label}</CardTitle>
                  <Badge variant="secondary" className="text-xs">{role.name}</Badge>
                </div>
                <CardDescription className="text-xs">{role.description}</CardDescription>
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
                                    onCheckedChange={() => handleToggle(role.name, perm.id, perm.name, checked)}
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

      <ConfirmDialog
        open={!!confirmAction}
        onOpenChange={(open) => { if (!open) setConfirmAction(null); }}
        title={confirmAction?.current ? 'Odebrać uprawnienie?' : 'Nadać uprawnienie?'}
        description={
          confirmAction?.current
            ? `Uprawnienie "${confirmAction.permName}" zostanie odebrane roli ${confirmAction.role}. Wszyscy użytkownicy z tą rolą natychmiast utracą ten dostęp.`
            : `Uprawnienie "${confirmAction?.permName}" zostanie nadane roli ${confirmAction?.role}. Wszyscy użytkownicy z tą rolą natychmiast uzyskają ten dostęp.`
        }
        confirmLabel={confirmAction?.current ? 'Odbierz uprawnienie' : 'Nadaj uprawnienie'}
        confirmVariant={confirmAction?.current ? 'destructive' : 'default'}
        loading={saving}
        onConfirm={executeToggle}
      />
    </div>
  );
}
