import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Trash2, Plus } from 'lucide-react';
import { fetchRedirects, createRedirect, saveRedirect, deleteRedirect, type RedirectRule } from '@/features/redirects/api';
import { notify } from '@/features/shared/helpers/messages';

export default function RedirectsPage() {
  const [rules, setRules] = useState<RedirectRule[]>([]);
  const [newSource, setNewSource] = useState('');
  const [newTarget, setNewTarget] = useState('');

  const load = () => fetchRedirects().then(setRules);
  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    if (!newSource.trim() || !newTarget.trim()) return;
    await createRedirect({ source_path: newSource.trim(), target_url: newTarget.trim() });
    setNewSource(''); setNewTarget('');
    load();
    notify.success('Przekierowanie dodane');
  };

  const handleToggle = async (id: string, isActive: boolean) => {
    await saveRedirect(id, { is_active: isActive });
    load();
  };

  const handleDelete = async (id: string) => {
    await deleteRedirect(id);
    load();
  };

  return (
    <div>
      <PageHeader title="Przekierowania 301" description="Zarządzaj regułami przekierowań URL" />
      <Card className="p-4 mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground mb-1 block">Ścieżka źródłowa</label>
            <Input placeholder="/stara-strona" value={newSource} onChange={(e) => setNewSource(e.target.value)} />
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground mb-1 block">Docelowy URL</label>
            <Input placeholder="/nowa-strona" value={newTarget} onChange={(e) => setNewTarget(e.target.value)} />
          </div>
          <Button onClick={handleAdd} disabled={!newSource.trim() || !newTarget.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj
          </Button>
        </div>
      </Card>

      <div className="space-y-2">
        {rules.map((r) => (
          <Card key={r.id} className="p-4 flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-mono">{r.source_path} → {r.target_url}</p>
              <p className="text-xs text-muted-foreground">Kod: {r.status_code}</p>
            </div>
            <Switch checked={r.is_active} onCheckedChange={(v) => handleToggle(r.id, v)} />
            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => handleDelete(r.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </Card>
        ))}
        {rules.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-8">Brak reguł przekierowań.</p>
        )}
      </div>
    </div>
  );
}
