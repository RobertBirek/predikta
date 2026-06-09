import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Send, LifeBuoy } from 'lucide-react';
import { DataTable } from '@/features/shared/table/DataTable';
import { notify, MSG } from '@/features/shared/helpers/messages';

type TicketStatus = 'open' | 'pending' | 'resolved' | 'closed';
type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';

type TicketRow = {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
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

const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString('pl-PL') : '—');

export default function SupportPage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [creating, setCreating] = useState(false);

  const [activeTicket, setActiveTicket] = useState<TicketRow | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase
      .from('support_tickets' as never)
      .select('id, subject, status, priority, created_at, updated_at')
      .order('updated_at', { ascending: false })) as unknown as { data: TicketRow[] | null };
    setTickets(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getUser();
      setUserId(data.user?.id ?? null);
    })();
    void fetchTickets();
  }, [fetchTickets]);

  const handleCreate = async () => {
    if (!subject.trim() || !body.trim()) {
      notify.error(MSG.ACTION_ERROR, 'Podaj temat i treść zgłoszenia');
      return;
    }
    setCreating(true);
    try {
      const { data: ticketId, error } = (await supabase.rpc('create_support_ticket' as never, { _subject: subject.trim(), _body: body.trim() } as never)) as unknown as { data: string | null; error: unknown };
      if (error) throw error;
      notify.success(MSG.CREATED, 'Zgłoszenie zostało wysłane');
      // E-mail SMTP do obsługi (best-effort; adresaci ustalani serwerowo)
      if (ticketId) {
        void supabase.functions.invoke('support-notify', {
          body: { ticket_id: ticketId, kind: 'new_ticket' },
        });
      }
      setSubject('');
      setBody('');
      setCreateOpen(false);
      void fetchTickets();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    } finally {
      setCreating(false);
    }
  };

  const loadThread = useCallback(async (ticket: TicketRow) => {
    setActiveTicket(ticket);
    setReply('');
    setLoadingThread(true);
    const { data } = (await supabase
      .from('support_messages' as never)
      .select('id, ticket_id, author_id, body, is_internal, created_at')
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: true })) as unknown as { data: MessageRow[] | null };
    setMessages(data ?? []);
    setLoadingThread(false);
  }, []);

  const sendReply = async () => {
    if (!activeTicket || !reply.trim()) return;
    setSending(true);
    try {
      const { error } = await supabase.from('support_messages' as never).insert({
        ticket_id: activeTicket.id,
        author_id: userId,
        body: reply.trim(),
        is_internal: false,
      } as never);
      if (error) throw error;
      setReply('');
      await Promise.all([fetchTickets(), loadThread(activeTicket)]);
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    } finally {
      setSending(false);
    }
  };

  const isClosed = activeTicket?.status === 'closed';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pomoc"
        description="Zakładaj zgłoszenia do obsługi i śledź odpowiedzi."
        actions={<Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" /> Nowe zgłoszenie</Button>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LifeBuoy className="h-5 w-5" /> Moje zgłoszenia</CardTitle>
          <CardDescription>Lista Twoich zgłoszeń. Otwórz, aby zobaczyć odpowiedzi i dopisać wiadomość.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={tickets}
            loading={loading}
            searchPlaceholder="Szukaj w zgłoszeniach..."
            searchableText={(t) => `${t.subject} ${t.status}`}
            emptyTitle="Brak zgłoszeń"
            emptyDescription="Nie masz jeszcze żadnych zgłoszeń. Załóż pierwsze przyciskiem „Nowe zgłoszenie”."
            columns={[
              { id: 'subject', header: 'Temat', sortable: true, accessor: (t) => t.subject, className: 'font-medium', cell: (t) => t.subject },
              { id: 'status', header: 'Status', cell: (t) => <Badge variant={STATUS[t.status].variant}>{STATUS[t.status].label}</Badge> },
              { id: 'created', header: 'Założono', sortable: true, accessor: (t) => t.created_at, cell: (t) => <span className="text-sm text-muted-foreground">{formatTime(t.created_at)}</span> },
              { id: 'updated', header: 'Aktualizacja', sortable: true, accessor: (t) => t.updated_at, cell: (t) => <span className="text-sm text-muted-foreground">{formatTime(t.updated_at)}</span> },
            ]}
            rowActions={(t) => (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => loadThread(t)}>Otwórz</Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      {/* Nowe zgłoszenie */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nowe zgłoszenie</DialogTitle>
            <DialogDescription>Opisz problem lub pytanie. Obsługa odpowie w tym wątku.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Temat</Label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Krótki opis sprawy" />
            </div>
            <div className="space-y-2">
              <Label>Treść</Label>
              <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Opisz szczegóły…" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Anuluj</Button>
              <Button onClick={handleCreate} disabled={creating || !subject.trim() || !body.trim()}>
                {creating ? 'Wysyłanie…' : 'Wyślij zgłoszenie'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Wątek */}
      <Dialog open={!!activeTicket} onOpenChange={(open) => { if (!open) setActiveTicket(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{activeTicket?.subject}</DialogTitle>
            <DialogDescription>
              {activeTicket && <>Status: {STATUS[activeTicket.status].label} · założono {formatTime(activeTicket.created_at)}</>}
            </DialogDescription>
          </DialogHeader>

          {activeTicket && (
            <div className="space-y-4">
              <div className="space-y-3">
                {loadingThread ? (
                  <p className="text-sm text-muted-foreground">Ładowanie wątku…</p>
                ) : messages.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Brak wiadomości.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`rounded-md border p-3 ${m.author_id === userId ? 'bg-muted/40' : ''}`}>
                      <div className="mb-1 text-xs text-muted-foreground">
                        {m.author_id === userId ? 'Ty' : 'Obsługa'} · {formatTime(m.created_at)}
                      </div>
                      <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    </div>
                  ))
                )}
              </div>

              <Separator />

              {isClosed ? (
                <p className="text-sm text-muted-foreground">To zgłoszenie jest zamknięte. Załóż nowe, jeśli potrzebujesz dalszej pomocy.</p>
              ) : (
                <div className="space-y-2">
                  <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Dopisz wiadomość…" />
                  <div className="flex justify-end">
                    <Button onClick={sendReply} disabled={sending || !reply.trim()}>
                      <Send className="mr-2 h-4 w-4" /> {sending ? 'Wysyłanie…' : 'Wyślij'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
