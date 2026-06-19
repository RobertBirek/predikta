import { useMemo, useState } from 'react';
import { useSystemModules } from '@/hooks/useSystemModules';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { notify } from '@/features/shared/helpers/messages';
import { Settings2, Loader2, Info, Layers, Globe, Flag } from 'lucide-react';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { PageHeader } from '@/features/shared/ui/PageHeader';

export default function AdminModulesPage() {
  const { modules, buildDisabledKeys, loading, refetch: refetchModules } = useSystemModules();
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const sortedModules = useMemo(() => {
    return [...modules].sort((a, b) => Number(b.is_core) - Number(a.is_core) || a.name.localeCompare(b.name));
  }, [modules]);

  const enabledCount = modules.filter((m) => m.is_enabled).length;
  const coreCount = modules.filter((m) => m.is_core).length;

  const toggleModule = async (moduleId: string, key: string, enabled: boolean, isCore: boolean) => {
    if (isCore && !enabled) {
      notify.error('Moduły rdzeniowe nie mogą zostać wyłączone');
      return;
    }

    setPendingKey(key);
    const { data: authData } = await supabase.auth.getUser();
    const updatePayload = {
      is_enabled: enabled,
      assigned_at: new Date().toISOString(),
      ...(authData.user?.id ? { assigned_by: authData.user.id } : {}),
    };
    const { error } = await (supabase.from('system_modules' as never).update(updatePayload as never).eq('id', moduleId) as unknown as Promise<{ error: { message: string } | null }>);
    if (error) {
      notify.error('Nie udało się zaktualizować modułu', error.message);
    } else {
      notify.success(`Moduł ${enabled ? 'włączony' : 'wyłączony'}`);
      await refetchModules();
    }
    setPendingKey(null);
  };

  if (loading) {
    return <LoadingState title="Ładowanie modułów systemowych" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Moduły systemowe"
        description="Zarządzanie widocznością modułów nawigacyjnych oraz placeholderami architektonicznymi."
      />

      {/* Stats */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="pt-6 flex items-center gap-3">
            <Layers className="h-8 w-8 text-primary" />
            <div>
              <p className="text-2xl font-bold">{modules.length}</p>
              <p className="text-sm text-muted-foreground">Wszystkich modułów</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 flex items-center gap-3">
            <Settings2 className="h-8 w-8 text-primary" />
            <div>
              <p className="text-2xl font-bold">{enabledCount}</p>
              <p className="text-sm text-muted-foreground">Aktywnych</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 flex items-center gap-3">
            <Info className="h-8 w-8 text-muted-foreground" />
            <div>
              <p className="text-2xl font-bold">{coreCount}</p>
              <p className="text-sm text-muted-foreground">Rdzeniowych (stałych)</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active modules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5" /> Lista modułów</CardTitle>
          <CardDescription>Wyłączenie modułu ukrywa go w nawigacji. Moduły core są zawsze aktywne.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sortedModules.map((moduleRow) => {
            const buildDisabled = buildDisabledKeys.has(moduleRow.key);
            return (
            <div key={moduleRow.id} className="border rounded-md p-3 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{moduleRow.name}</p>
                  {moduleRow.is_core && <Badge variant="secondary">Core</Badge>}
                  {buildDisabled && <Badge variant="destructive">Wyłączony w kompilacji</Badge>}
                  <Badge variant="outline">{moduleRow.nav_section}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{moduleRow.description || 'Brak opisu modułu'}</p>
                <p className="text-xs text-muted-foreground font-mono">{moduleRow.key}</p>
                {moduleRow.required_entitlement_key && (
                  <p className="text-xs text-muted-foreground">Entitlement: <span className="font-mono">{moduleRow.required_entitlement_key}</span></p>
                )}
              </div>
              {pendingKey === moduleRow.key ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Switch
                  checked={moduleRow.is_enabled && !buildDisabled}
                  disabled={moduleRow.is_core || buildDisabled || pendingKey !== null}
                  onCheckedChange={(checked) => toggleModule(moduleRow.id, moduleRow.key, checked, moduleRow.is_core)}
                />
              )}
            </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Future extensions */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Globe className="h-4 w-4" /> Workspaces</CardTitle>
            <CardDescription>Przygotowane pod przyszłą architekturę multi-tenant</CardDescription>
          </CardHeader>
          <CardContent>
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription className="text-sm">
                System jest architektonicznie gotowy na rozdzielenie danych per workspace.
                Tabele <span className="font-mono text-xs">workspaces</span> i <span className="font-mono text-xs">workspace_memberships</span> istnieją jako placeholdery.
                Aktywacja nastąpi w przyszłej wersji.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Flag className="h-4 w-4" /> Feature Flags</CardTitle>
            <CardDescription>Gotowe do stopniowego rolloutu funkcji</CardDescription>
          </CardHeader>
          <CardContent>
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription className="text-sm">
                Warstwa <span className="font-mono text-xs">feature_flags</span> pozwoli na kontrolowane uruchamianie nowych funkcji
                bez konieczności przebudowy rdzenia. Interfejs zarządzania pojawi się w przyszłej wersji.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
