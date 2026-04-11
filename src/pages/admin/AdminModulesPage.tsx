import { useMemo, useState } from 'react';
import { useSystemModules } from '@/hooks/useSystemModules';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Settings2, Loader2 } from 'lucide-react';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { auditSafe } from '@/features/shared/helpers/audit';

export default function AdminModulesPage() {
  const { modules, loading } = useSystemModules();
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const sortedModules = useMemo(() => {
    return [...modules].sort((a, b) => Number(b.is_core) - Number(a.is_core) || a.name.localeCompare(b.name));
  }, [modules]);

  const toggleModule = async (moduleId: string, key: string, enabled: boolean, isCore: boolean) => {
    if (isCore && !enabled) {
      toast.error('Moduły rdzeniowe nie mogą zostać wyłączone');
      return;
    }

    setPendingKey(key);
    const { error } = await supabase.from('system_modules').update({ is_enabled: enabled }).eq('id', moduleId);
    if (error) {
      toast.error('Nie udało się zaktualizować modułu', { description: error.message });
    } else {
      await auditSafe('settings.updated', {
        entityType: 'system_module',
        entityId: moduleId,
        details: { key, is_enabled: enabled },
      });
      toast.success(`Moduł ${enabled ? 'włączony' : 'wyłączony'}`);
      window.location.reload();
    }
    setPendingKey(null);
  };

  if (loading) {
    return <LoadingState title="Ładowanie modułów systemowych" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Moduły systemowe</h1>
        <p className="text-muted-foreground mt-1">
          Zarządzanie widocznością modułów nawigacyjnych oraz placeholderami architektonicznymi.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5" /> Lista modułów</CardTitle>
          <CardDescription>Wyłączenie modułu ukrywa go w nawigacji. Moduły core są zawsze aktywne.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sortedModules.map((moduleRow) => (
            <div key={moduleRow.id} className="border rounded-md p-3 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{moduleRow.name}</p>
                  {moduleRow.is_core && <Badge variant="secondary">Core</Badge>}
                  <Badge variant="outline">{moduleRow.nav_section}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{moduleRow.description || 'Brak opisu modułu'}</p>
                <p className="text-xs text-muted-foreground font-mono">{moduleRow.key}</p>
              </div>
              {pendingKey === moduleRow.key ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Switch
                  checked={moduleRow.is_enabled}
                  disabled={moduleRow.is_core || pendingKey !== null}
                  onCheckedChange={(checked) => toggleModule(moduleRow.id, moduleRow.key, checked, moduleRow.is_core)}
                />
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
