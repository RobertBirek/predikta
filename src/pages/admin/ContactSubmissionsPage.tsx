import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { DataTable } from '@/features/shared/table/DataTable';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fetchSubmissions, markAsRead } from '@/features/contact/api';
import { notify } from '@/features/shared/helpers/messages';
import { useHasPermission } from '@/hooks/useHasPermission';
import { Eye } from 'lucide-react';

export default function ContactSubmissionsPage() {
  const { allowed, loading: checking } = useHasPermission('settings.manage');
  const canWrite = allowed && !checking;
  const [subs, setSubs] = useState<Awaited<ReturnType<typeof fetchSubmissions>>>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetchSubmissions().then(setSubs).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleMarkRead = async (id: string) => {
    if (!canWrite) return;
    try {
      await markAsRead(id);
      setSubs(rows => rows.map(row => row.id === id ? { ...row, is_read: true } : row));
      notify.success('Oznaczono jako przeczytane');
    } catch {
      notify.error('Nie udało się potwierdzić zmiany zgłoszenia.');
    }
  };

  if (loading) return <LoadingState title="Ładowanie zgłoszeń" />;

  return (
    <div>
      <PageHeader title="Zgłoszenia kontaktowe" description="Wiadomości z formularza kontaktowego" />
      <DataTable
        rows={subs}
        columns={[
          { id: 'name', header: 'Imię', cell: (r) => r.name },
          { id: 'email', header: 'Email', cell: (r) => r.email },
          { id: 'subject', header: 'Temat', cell: (r) => r.subject || '—' },
          { id: 'message', header: 'Wiadomość', cell: (r) => <span className="line-clamp-2 text-sm">{r.message}</span> },
          { id: 'read', header: 'Status', cell: (r) => r.is_read ? <Badge variant="secondary">Przeczytane</Badge> : <Badge>Nowe</Badge> },
          { id: 'date', header: 'Data', cell: (r) => new Date(r.created_at).toLocaleDateString('pl-PL') },
        ]}
        emptyTitle="Brak zgłoszeń"
        rowActions={(r) => canWrite && !r.is_read ? (
          <Button aria-label="Oznacz jako przeczytane" variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleMarkRead(r.id)}>
            <Eye className="h-4 w-4" />
          </Button>
        ) : undefined}
      />
    </div>
  );
}
