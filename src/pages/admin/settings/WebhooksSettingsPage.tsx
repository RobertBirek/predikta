import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Trash2, Pencil, Loader2, Webhook, History, CheckCircle2, XCircle, Send, AlertTriangle } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';
import { formatDistanceToNow } from 'date-fns';
import { pl } from 'date-fns/locale';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { exportWebhookLogsToCsv } from '@/lib/csvExport';
import {
  createWebhook,
  deleteWebhook,
  getWebhook,
  listWebhooks,
  toggleWebhook,
  updateWebhook,
  type WebhookSafe,
} from '@/lib/securitySettingsApi';

type WebhookEventOption = { code: string; name: string; description: string | null };

type WebhookRow = WebhookSafe;

type WebhookLog = {
  id: string;
  webhook_id: string;
  event: string;
  response_status: number | null;
  success: boolean;
  created_at: string;
};

const EMPTY_FORM = { name: '', url: '', secret: '', events: [] as string[], is_active: true };

export default function WebhooksSettingsPage() {
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [logs, setLogs] = useState<WebhookLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [selectedWebhookId, setSelectedWebhookId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<{ id: string; name: string } | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: availableEvents = [], isLoading: eventsLoading } = useQuery<WebhookEventOption[]>({
    queryKey: ['webhook_events', 'active'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('webhook_events')
        .select('code, name, description')
        .eq('is_active', true)
        .order('code');
      if (error) throw error;
      return (data ?? []) as WebhookEventOption[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const fetchWebhooks = async () => {
    setLoading(true);
    const data = await listWebhooks();
    setWebhooks(data);
    setLoading(false);
  };

  useEffect(() => { fetchWebhooks(); }, []);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = async (w: WebhookRow) => {
    setEditId(w.id);
    setForm({ name: w.name, url: w.url, secret: '', events: w.events || [], is_active: w.is_active });

    try {
      const freshWebhook = await getWebhook(w.id);
      if (freshWebhook) {
        setForm({
          name: freshWebhook.name,
          url: freshWebhook.url,
          secret: '',
          events: freshWebhook.events || [],
          is_active: freshWebhook.is_active,
        });
      }
    } catch (error: any) {
      toast.error('Nie udało się pobrać szczegółów webhooka', { description: error?.message });
    }

    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.url.trim()) {
      toast.error('Nazwa i URL są wymagane');
      return;
    }
    if (form.events.length === 0) {
      toast.error('Wybierz co najmniej jedno zdarzenie');
      return;
    }
    setSaving(true);
    if (editId) {
      const updatePayload: Record<string, unknown> = {
        name: form.name,
        url: form.url,
        events: form.events as any,
        is_active: form.is_active,
      };
      if (form.secret.trim()) {
        updatePayload.secret_ref = form.secret;
      }

      try {
        await updateWebhook(editId, updatePayload as {
          name: string;
          url: string;
          secret_ref?: string;
          events: string[];
          is_active: boolean;
        });
        toast.success('Webhook zaktualizowany');
      } catch (error) {
        toast.error('Błąd zapisu', { description: error instanceof Error ? error.message : 'Nieznany błąd' });
      }
    } else {
      try {
        await createWebhook({
          name: form.name,
          url: form.url,
          secret_ref: form.secret,
          events: form.events,
          is_active: form.is_active,
        });
        toast.success('Webhook utworzony');
      } catch (error) {
        toast.error('Błąd tworzenia', { description: error instanceof Error ? error.message : 'Nieznany błąd' });
      }
    }
    setSaving(false);
    setDialogOpen(false);
    fetchWebhooks();
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteWebhook(id);
      toast.success('Webhook usunięty');
      fetchWebhooks();
    } catch (error) {
      toast.error('Błąd usuwania', { description: error instanceof Error ? error.message : 'Nieznany błąd' });
    }
  };

  const handleToggle = (id: string, active: boolean) => {
    if (!active) {
      const wh = webhooks.find(w => w.id === id);
      setConfirmDeactivate({ id, name: wh?.name || '' });
    } else {
      executeToggle(id, active);
    }
  };

  const executeToggle = async (id: string, active: boolean) => {
    try {
      await toggleWebhook(id, active);
      fetchWebhooks();
    } catch (error) {
      toast.error('Błąd zmiany statusu webhooka', { description: error instanceof Error ? error.message : 'Nieznany błąd' });
    } finally {
      setConfirmDeactivate(null);
    }
  };

  const openLogs = async (webhookId: string) => {
    setSelectedWebhookId(webhookId);
    setLogsOpen(true);
    const { data } = await supabase.from('webhook_logs').select('*').eq('webhook_id', webhookId).order('created_at', { ascending: false }).limit(50);
    setLogs((data as any[]) || []);
  };

  const handleTestDispatch = async (webhookId: string) => {
    const targetWebhook = webhooks.find((w) => w.id === webhookId);
    const events = (targetWebhook?.events as string[] | undefined) ?? [];
    const testEvent = events[0];

    if (!testEvent) {
      toast.error('Webhook nie ma przypisanych zdarzeń', {
        description: 'Edytuj webhook i wybierz przynajmniej jedno zdarzenie, aby wykonać test.',
      });
      return;
    }

    setTestingWebhookId(webhookId);
    const { data, error } = await supabase.functions.invoke('dispatch-webhook', {
      body: {
        event: testEvent,
        webhook_id: webhookId,
        payload: {
          source: 'manual_test',
          tested_at: new Date().toISOString(),
        },
      },
    });
    setTestingWebhookId(null);

    if (error || data?.error) {
      toast.error('Test webhooka nie powiódł się', { description: data?.error || error?.message });
      return;
    }

    await auditSafe('webhook.test_dispatched', { entityType: 'webhook', entityId: webhookId, details: { type: 'manual_test_dispatch', event: testEvent } });
    toast.success(`Wysłano testowy webhook (${testEvent})`);
  };

  const toggleEvent = (code: string) => {
    setForm(f => ({
      ...f,
      events: f.events.includes(code) ? f.events.filter(e => e !== code) : [...f.events, code],
    }));
  };

  if (loading) {
    return <LoadingState title="Ładowanie webhooków" />;
  }

  const deleteWebhookName = webhooks.find(w => w.id === confirmDeleteId)?.name;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><Webhook className="h-5 w-5" /> Webhooks</CardTitle>
            <CardDescription>Konfiguruj endpointy do powiadamiania zewnętrznych systemów o zdarzeniach.</CardDescription>
          </div>
          <Button onClick={openCreate} size="sm"><Plus className="mr-2 h-4 w-4" /> Dodaj webhook</Button>
        </CardHeader>
        <CardContent>
          {webhooks.length === 0 ? (
            <EmptyState title="Brak webhooków" description="Dodaj pierwszy webhook, aby wysyłać zdarzenia do systemów zewnętrznych." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nazwa</TableHead>
                  <TableHead>URL</TableHead>
                  <TableHead>Zdarzenia</TableHead>
                  <TableHead>Aktywny</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {webhooks.map(w => (
                  <TableRow key={w.id}>
                    <TableCell className="font-medium">{w.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">{w.url}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(w.events || []).slice(0, 3).map(e => (
                          <Badge key={e} variant="secondary" className="text-xs">{e}</Badge>
                        ))}
                        {(w.events || []).length > 3 && <Badge variant="outline" className="text-xs">+{w.events.length - 3}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <StatusBadge variant="webhook" status={w.is_active ? 'active' : 'inactive'} />
                        <Switch checked={w.is_active} onCheckedChange={(v) => handleToggle(w.id, v)} />
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleTestDispatch(w.id)}
                          title="Test dispatch"
                          disabled={testingWebhookId === w.id || !w.is_active}
                        >
                          {testingWebhookId === w.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openLogs(w.id)} title="Logi">
                          <History className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(w)} title="Edytuj">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(w.id)} title="Usuń">
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Webhooki wysyłają dane do zewnętrznych systemów</p>
            <p className="text-xs mt-0.5 opacity-80">Upewnij się, że URL endpointu jest zaufany. Payload może zawierać dane użytkowników i zdarzenia systemowe.</p>
          </div>
        </div>
      </div>

      {/* Confirm delete */}
      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}
        title="Usunąć webhook?"
        description={`Webhook "${deleteWebhookName}" zostanie trwale usunięty wraz z historią wywołań. Zewnętrzny system przestanie otrzymywać powiadomienia. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń webhook"
        onConfirm={async () => {
          if (confirmDeleteId) await handleDelete(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      {/* Confirm deactivate */}
      <ConfirmDialog
        open={!!confirmDeactivate}
        onOpenChange={(open) => { if (!open) setConfirmDeactivate(null); }}
        title="Dezaktywować webhook?"
        description={`Webhook "${confirmDeactivate?.name}" przestanie wysyłać zdarzenia do zewnętrznego systemu. Możesz go ponownie aktywować w dowolnym momencie.`}
        confirmLabel="Dezaktywuj"
        confirmVariant="destructive"
        onConfirm={() => {
          if (confirmDeactivate) executeToggle(confirmDeactivate.id, false);
        }}
      />

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edytuj webhook' : 'Nowy webhook'}</DialogTitle>
            <DialogDescription>Ustaw URL i wybierz zdarzenia, na które webhook będzie reagować.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Nazwa</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="np. Slack Integration" />
            </div>
            <div className="space-y-2">
              <Label>URL</Label>
              <Input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://..." />
            </div>
            <div className="space-y-2">
              <Label>Secret (opcjonalny)</Label>
              <Input value={form.secret} onChange={e => setForm(f => ({ ...f, secret: e.target.value }))} placeholder="Klucz do podpisu HMAC" />
              <p className="text-xs text-muted-foreground">Użyty do podpisywania payloadu nagłówkiem X-Webhook-Signature.</p>
            </div>
            <Separator />
            <div className="space-y-2">
              <Label>Zdarzenia</Label>
              {eventsLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Wczytywanie listy zdarzeń...
                </div>
              ) : availableEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground py-3">
                  Brak aktywnych typów zdarzeń w katalogu (webhook_events).
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-[200px] overflow-y-auto">
                  {availableEvents.map((ev) => (
                    <label key={ev.code} className="flex items-center gap-2 cursor-pointer text-sm">
                      <Checkbox checked={form.events.includes(ev.code)} onCheckedChange={() => toggleEvent(ev.code)} />
                      <span>{ev.name}</span>
                      <span className="text-xs text-muted-foreground ml-auto">{ev.code}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.is_active} onCheckedChange={v => setForm(f => ({ ...f, is_active: v }))} id="wh-active" />
              <Label htmlFor="wh-active">Aktywny</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Anuluj</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editId ? 'Zapisz' : 'Utwórz'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Logs Dialog */}
      <Dialog open={logsOpen} onOpenChange={setLogsOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Historia wywołań</DialogTitle>
            <DialogDescription>Ostatnie 50 wywołań tego webhooka.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => exportWebhookLogsToCsv(logs)}>
              Eksport CSV
            </Button>
          </div>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Brak logów.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Zdarzenie</TableHead>
                  <TableHead>HTTP</TableHead>
                  <TableHead>Kiedy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map(l => (
                  <TableRow key={l.id}>
                    <TableCell>
                      {l.success ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <XCircle className="h-4 w-4 text-destructive" />}
                    </TableCell>
                    <TableCell className="text-sm">{l.event}</TableCell>
                    <TableCell><Badge variant={l.success ? 'secondary' : 'destructive'} className="text-xs">{l.response_status ?? '—'}</Badge></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(l.created_at), { addSuffix: true, locale: pl })}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
