import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LifeBuoy, MessageSquare, Send } from 'lucide-react';
import { DataTable } from '@/features/shared/table/DataTable';
import { notify, MSG } from '@/features/shared/helpers/messages';
import { notifySafe } from '@/features/shared/helpers/notifications';
import { useHasPermission } from '@/hooks/useHasPermission';
import { adminUsersApi, type AdminUser } from '@/lib/adminUsersApi';

type TicketStatus = 'open' | 'pending' | 'resolved' | 'closed';
type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';

type TicketRow = {
  id: string;
  user_id: string;
  requester_email: string | null;
  requester_name: string | null;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigned_to: string | null;
  assignee_email: string | null;
  message_count: number;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

type MessageRow = {
  id: string;
  ticket_id: string;
  author_id: string | null;
  body: string;
  is_internal: boolean;
  created_at: string;
};

const STATUS: Record<TicketStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  open: { label: 'Otwarte', variant: 'default' },
  pending: { label: 'Oczekuje', variant: 'secondary' },
  resolved: { label: 'Rozwiązane', variant: 'outline' },
  closed: { label: 'Zamknięte', variant: 'secondary' },
};

const PRIORITY: Record<TicketPriority, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  low: { label: 'Niski', variant: 'outline' },
  normal: { label: 'Normalny', variant: 'secondary' },
  high: { label: 'Wysoki', variant: 'default' },
  urgent: { label: 'Pilny', variant: 'destructive' },
};

const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString('pl-PL') : '—');

export default function SupportSettingsPage() {
  const { allowed: canManage } = useHasPermission('support.manage');

  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<AdminUser[]>([]);

  const [activeTicket, setActiveTicket] = useState<TicketRow | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [reply, setReply] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase.rpc('list_support_tickets' as never, { _limit: 500 } as never)) as unknown as {
      data: TicketRow[] | null;
    };
    setTickets(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    if (!canManage) return;
    void (async () => {
      try {
        const { users } = await adminUsersApi.listUsers();
        setStaff(users.filter((u) => u.roles.some((r) => r === 'admin' || r === 'super_admin')));
      } catch {
        // lista obsługi jest pomocnicza — brak nie blokuje panelu
      }
    })();
  }, [canManage]);

  const loadThread = useCallback(async (ticket: TicketRow) => {
    setActiveTicket(ticket);
    setReply('');
    setIsInternal(false);
    setLoadingThread(true);
    const { data } = (await supabase
      .from('support_messages' as never)
      .select('id, ticket_id, author_id, body, is_internal, created_at')
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: true })) as unknown as { data: MessageRow[] | null };
    setMessages(data ?? []);
    setLoadingThread(false);
  }, []);

  const refreshActive = useCallback(async () => {
    if (!activeTicket) return;
    await Promise.all([fetchTickets(), loadThread(activeTicket)]);
  }, [activeTicket, fetchTickets, loadThread]);

  const updateTicket = async (patch: Partial<Pick<TicketRow, 'status' | 'priority' | 'assigned_to'>>) => {
    if (!activeTicket) return;
    try {
      const { error } = await supabase.from('support_tickets' as never).update(patch as never).eq('id', activeTicket.id);
      if (error) throw error;
      setActiveTicket({ ...activeTicket, ...patch });
      if (patch.status) {
        await notifySafe({
          userId: activeTicket.user_id,
          title: 'Aktualizacja zgłoszenia',
          message: `Status Twojego zgłoszenia "${activeTicket.subject}" zmieniono na: ${STATUS[patch.status].label}.`,
          type: 'info',
          link: '/support',
        });
        // E-mail SMTP (best-effort; adresat ustalany serwerowo)
        void supabase.functions.invoke('support-notify', {
          body: { ticket_id: activeTicket.id, kind: 'status', status: patch.status },
        });
      }
      void fetchTickets();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const sendReply = async () => {
    if (!activeTicket || !reply.trim()) return;
    setSending(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const authorId = auth.user?.id;
      const { error } = await supabase.from('support_messages' as never).insert({
        ticket_id: activeTicket.id,
        author_id: authorId,
        body: reply.trim(),
        is_internal: isInternal,
      } as never);
      if (error) throw error;

      // odpowiedź zgłaszającemu (nie dotyczy notatek wewnętrznych)
      if (!isInternal) {
        await notifySafe({
          userId: activeTicket.user_id,
          title: 'Odpowiedź na zgłoszenie',
          message: `Otrzymałeś odpowiedź w zgłoszeniu "${activeTicket.subject}".`,
          type: 'info',
          link: '/support',
        });
        // E-mail SMTP (best-effort; adresat ustalany serwerowo)
        void supabase.functions.invoke('support-notify', {
          body: { ticket_id: activeTicket.id, kind: 'reply' },
        });
      }
      setReply('');
      setIsInternal(false);
      await refreshActive();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LifeBuoy className="h-5 w-5" /> Helpdesk</CardTitle>
          <CardDescription>Zgłoszenia użytkowników. Otwórz zgłoszenie, aby odpowiedzieć, zmienić status, priorytet lub przypisać obsługę.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={tickets}
            loading={loading}
            searchPlaceholder="Szukaj zgłoszeń..."
            searchableText={(t) => `${t.subject} ${t.requester_email ?? ''} ${t.requester_name ?? ''} ${t.status}`}
            emptyTitle="Brak zgłoszeń"
            emptyDescription="Gdy użytkownicy złożą zgłoszenia, pojawią się tutaj."
            columns={[
              { id: 'subject', header: 'Temat', sortable: true, accessor: (t) => t.subject, className: 'font-medium', cell: (t) => t.subject },
              {
                id: 'requester', header: 'Zgłaszający',
                cell: (t) => (
                  <div className="flex flex-col">
                    <span>{t.requester_name || '—'}</span>
                    <span className="text-xs text-muted-foreground">{t.requester_email ?? t.user_id}</span>
                  </div>
                ),
              },
              { id: 'priority', header: 'Priorytet', cell: (t) => <Badge variant={PRIORITY[t.priority].variant}>{PRIORITY[t.priority].label}</Badge> },
              { id: 'status', header: 'Status', cell: (t) => <Badge variant={STATUS[t.status].variant}>{STATUS[t.status].label}</Badge> },
              { id: 'messages', header: 'Wiadomości', cell: (t) => <span className="flex items-center gap-1 text-sm text-muted-foreground"><MessageSquare className="h-3.5 w-3.5" /> {t.message_count}</span> },
              { id: 'updated', header: 'Aktywność', sortable: true, accessor: (t) => t.updated_at, cell: (t) => <span className="text-sm text-muted-foreground">{formatTime(t.last_message_at ?? t.updated_at)}</span> },
            ]}
            rowActions={(t) => (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => loadThread(t)}>Otwórz</Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      <Dialog open={!!activeTicket} onOpenChange={(open) => { if (!open) setActiveTicket(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{activeTicket?.subject}</DialogTitle>
            <DialogDescription>
              {activeTicket?.requester_name || activeTicket?.requester_email} · założono {formatTime(activeTicket?.created_at ?? null)}
            </DialogDescription>
          </DialogHeader>

          {activeTicket && (
            <div className="space-y-4">
              {/* Sterowanie zgłoszeniem */}
              {canManage && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">Status</p>
                    <Select value={activeTicket.status} onValueChange={(v) => updateTicket({ status: v as TicketStatus })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(STATUS) as TicketStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS[s].label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">Priorytet</p>
                    <Select value={activeTicket.priority} onValueChange={(v) => updateTicket({ priority: v as TicketPriority })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(PRIORITY) as TicketPriority[]).map((p) => <SelectItem key={p} value={p}>{PRIORITY[p].label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">Przypisane do</p>
                    <Select
                      value={activeTicket.assigned_to ?? 'none'}
                      onValueChange={(v) => updateTicket({ assigned_to: v === 'none' ? null : v })}
                    >
                      <SelectTrigger className="h-9"><SelectValue placeholder="Nieprzypisane" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Nieprzypisane</SelectItem>
                        {staff.map((u) => <SelectItem key={u.id} value={u.id}>{`${u.profile?.first_name ?? ''} ${u.profile?.last_name ?? ''}`.trim() || u.email}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <Separator />

              {/* Wątek */}
              <div className="space-y-3">
                {loadingThread ? (
                  <p className="text-sm text-muted-foreground">Ładowanie wątku…</p>
                ) : messages.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Brak wiadomości w tym zgłoszeniu.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`rounded-md border p-3 ${m.is_internal ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/20' : ''} ${m.author_id === activeTicket.user_id ? '' : 'bg-muted/40'}`}>
                      <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{m.author_id === activeTicket.user_id ? 'Zgłaszający' : 'Obsługa'}</span>
                        {m.is_internal && <Badge variant="outline" className="text-[10px]">Notatka wewnętrzna</Badge>}
                        <span>· {formatTime(m.created_at)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Odpowiedź */}
              {canManage && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Napisz odpowiedź…" />
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox checked={isInternal} onCheckedChange={(v) => setIsInternal(!!v)} />
                        <span>Notatka wewnętrzna (niewidoczna dla zgłaszającego)</span>
                      </label>
                      <Button onClick={sendReply} disabled={sending || !reply.trim()}>
                        <Send className="mr-2 h-4 w-4" /> {sending ? 'Wysyłanie…' : 'Wyślij'}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
