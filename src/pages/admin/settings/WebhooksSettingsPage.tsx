import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Trash2, Pencil, Loader2, Webhook, History, CheckCircle2, XCircle, Send, AlertTriangle } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';
import { formatDistanceToNow } from 'date-fns';
import { pl } from 'date-fns/locale';
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from '@/components/ui/form';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { DataTable } from '@/features/shared/table/DataTable';
import { FormActions } from '@/features/shared/forms/FormActions';
import { requiredString, urlSchema } from '@/features/shared/forms/schemas';
import { notify, MSG, LABELS } from '@/features/shared/helpers/messages';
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

const webhookSchema = z.object({
  name: requiredString('Nazwa'),
  url: urlSchema,
  secret: z.string().optional().or(z.literal('')),
  events: z.array(z.string()).min(1, 'Wybierz co najmniej jedno zdarzenie'),
  is_active: z.boolean(),
});

type WebhookForm = z.infer<typeof webhookSchema>;

const EMPTY_FORM: WebhookForm = { name: '', url: '', secret: '', events: [], is_active: true };

export default function WebhooksSettingsPage() {
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [logs, setLogs] = useState<WebhookLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [selectedWebhookId, setSelectedWebhookId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<{ id: string; name: string } | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);

  const form = useForm<WebhookForm>({
    resolver: zodResolver(webhookSchema),
    defaultValues: EMPTY_FORM,
  });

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

  const fetchWebhooks = useCallback(async () => {
    setLoading(true);
    const data = await listWebhooks();
    setWebhooks(data);
    setLoading(false);
  }, []);

  const fetchLogs = useCallback(async (webhookId: string) => {
    const { data } = await supabase
      .from('webhook_logs')
      .select('*')
      .eq('webhook_id', webhookId)
      .order('created_at', { ascending: false })
      .limit(50);
    setLogs((data as WebhookLog[]) || []);
  }, []);

  useEffect(() => {
    void fetchWebhooks();

    const channel = supabase
      .channel('webhooks-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'webhooks',
        },
        () => {
          void fetchWebhooks();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchWebhooks]);

  useEffect(() => {
    if (!logsOpen || !selectedWebhookId) {
      return;
    }

    void fetchLogs(selectedWebhookId);

    const channel = supabase
      .channel(`webhook-logs-${selectedWebhookId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'webhook_logs',
          filter: `webhook_id=eq.${selectedWebhookId}`,
        },
        () => {
          void fetchLogs(selectedWebhookId);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchLogs, logsOpen, selectedWebhookId]);

  const openCreate = () => {
    setEditId(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = async (w: WebhookRow) => {
    setEditId(w.id);
    form.reset({ name: w.name, url: w.url, secret: '', events: w.events || [], is_active: w.is_active });

    try {
      const freshWebhook = await getWebhook(w.id);
      if (freshWebhook) {
        form.reset({
          name: freshWebhook.name,
          url: freshWebhook.url,
          secret: '',
          events: freshWebhook.events || [],
          is_active: freshWebhook.is_active,
        });
      }
    } catch (error: any) {
      notify.error('Nie udało się pobrać szczegółów webhooka', error?.message);
    }

    setDialogOpen(true);
  };

  const handleSave = async (values: WebhookForm) => {
    if (editId) {
      const updatePayload: Record<string, unknown> = {
        name: values.name,
        url: values.url,
        events: values.events as any,
        is_active: values.is_active,
      };
      if (values.secret?.trim()) {
        updatePayload.secret_ref = values.secret;
      }

      try {
        await updateWebhook(editId, updatePayload as {
          name: string;
          url: string;
          secret_ref?: string;
          events: string[];
          is_active: boolean;
        });
        notify.success(MSG.SAVED, 'Webhook zaktualizowany');
      } catch (error) {
        notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
        return;
      }
    } else {
      try {
        await createWebhook({
          name: values.name,
          url: values.url,
          secret_ref: values.secret ?? '',
          events: values.events,
          is_active: values.is_active,
        });
        notify.success(MSG.CREATED, 'Webhook utworzony');
      } catch (error) {
        notify.error('Błąd tworzenia', error instanceof Error ? error.message : 'Nieznany błąd');
        return;
      }
    }
    setDialogOpen(false);
    fetchWebhooks();
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteWebhook(id);
      notify.success(MSG.DELETED, 'Webhook usunięty');
      fetchWebhooks();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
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
      notify.error('Błąd zmiany statusu webhooka', error instanceof Error ? error.message : 'Nieznany błąd');
    } finally {
      setConfirmDeactivate(null);
    }
  };

  const openLogs = async (webhookId: string) => {
    setSelectedWebhookId(webhookId);
    setLogsOpen(true);
    await fetchLogs(webhookId);
  };

  const handleTestDispatch = async (webhookId: string) => {
    const targetWebhook = webhooks.find((w) => w.id === webhookId);
    const events = (targetWebhook?.events as string[] | undefined) ?? [];
    const testEvent = events[0];

    if (!testEvent) {
      notify.error('Webhook nie ma przypisanych zdarzeń', 'Edytuj webhook i wybierz przynajmniej jedno zdarzenie, aby wykonać test.');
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
      notify.error('Test webhooka nie powiódł się', data?.error || error?.message);
      return;
    }

    await auditSafe('webhook.test_dispatched', { entityType: 'webhook', entityId: webhookId, details: { type: 'manual_test_dispatch', event: testEvent } });
    notify.success(MSG.SENT, `Wysłano testowy webhook (${testEvent})`);
  };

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
          <DataTable
            rows={webhooks}
            loading={loading}
            searchPlaceholder="Szukaj webhooków..."
            searchableText={(w) => `${w.name} ${w.url} ${(w.events || []).join(' ')}`}
            emptyTitle="Brak webhooków"
            emptyDescription="Dodaj pierwszy webhook, aby wysyłać zdarzenia do systemów zewnętrznych."
            columns={[
              { id: 'name', header: 'Nazwa', sortable: true, accessor: (w) => w.name, className: 'font-medium', cell: (w) => w.name },
              { id: 'url', header: 'URL', className: 'text-xs text-muted-foreground max-w-[200px] truncate', cell: (w) => w.url },
              {
                id: 'events', header: 'Zdarzenia',
                cell: (w) => (
                  <div className="flex flex-wrap gap-1">
                    {(w.events || []).slice(0, 3).map(e => <Badge key={e} variant="secondary" className="text-xs">{e}</Badge>)}
                    {(w.events || []).length > 3 && <Badge variant="outline" className="text-xs">+{w.events.length - 3}</Badge>}
                  </div>
                ),
              },
              {
                id: 'active', header: 'Aktywny',
                cell: (w) => (
                  <div className="flex items-center gap-2">
                    <StatusBadge variant="webhook" status={w.is_active ? 'active' : 'inactive'} />
                    <Switch checked={w.is_active} onCheckedChange={(v) => handleToggle(w.id, v)} />
                  </div>
                ),
              },
            ]}
            rowActions={(w) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" onClick={() => handleTestDispatch(w.id)} title="Test dispatch" disabled={testingWebhookId === w.id || !w.is_active}>
                  {testingWebhookId === w.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" size="icon" onClick={() => openLogs(w.id)} title="Logi"><History className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" onClick={() => openEdit(w)} title="Edytuj"><Pencil className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(w.id)} title="Usuń"><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div>
            )}
          />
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
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Nazwa</FormLabel><FormControl><Input placeholder="np. Slack Integration" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="url" render={({ field }) => (
                <FormItem><FormLabel>URL</FormLabel><FormControl><Input placeholder="https://..." {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="secret" render={({ field }) => (
                <FormItem>
                  <FormLabel>Secret (opcjonalny)</FormLabel>
                  <FormControl><Input placeholder="Klucz do podpisu HMAC" {...field} /></FormControl>
                  <FormDescription>Użyty do podpisywania payloadu nagłówkiem X-Webhook-Signature.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <Separator />
              <FormField control={form.control} name="events" render={({ field }) => (
                <FormItem>
                  <FormLabel>Zdarzenia</FormLabel>
                  {eventsLoading ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                      <Loader2 className="h-4 w-4 animate-spin" /> Wczytywanie listy zdarzeń...
                    </div>
                  ) : availableEvents.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-3">Brak aktywnych typów zdarzeń w katalogu (webhook_events).</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 max-h-[200px] overflow-y-auto">
                      {availableEvents.map((ev) => (
                        <label key={ev.code} className="flex items-center gap-2 cursor-pointer text-sm">
                          <Checkbox
                            checked={field.value.includes(ev.code)}
                            onCheckedChange={() => field.onChange(
                              field.value.includes(ev.code)
                                ? field.value.filter((e) => e !== ev.code)
                                : [...field.value, ev.code],
                            )}
                          />
                          <span>{ev.name}</span>
                          <span className="text-xs text-muted-foreground ml-auto">{ev.code}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="is_active" render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} id="wh-active" /></FormControl>
                  <FormLabel htmlFor="wh-active" className="!mt-0">Aktywny</FormLabel>
                </FormItem>
              )} />
              <FormActions
                onCancel={() => setDialogOpen(false)}
                loading={form.formState.isSubmitting}
                submitLabel={editId ? LABELS.save : LABELS.create}
              />
            </form>
          </Form>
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
            <EmptyState title="Brak logów" description="Ten webhook nie ma jeszcze historii wywołań." />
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
