import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { DataTable } from '@/features/shared/table/DataTable';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { fetchAllReviews, toggleReviewPublished, deleteReview, type ReviewRow } from '@/features/reviews/api';
import { notify } from '@/features/shared/helpers/messages';
import { Check, X, Trash2 } from 'lucide-react';

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetchAllReviews().then(setReviews).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleToggle = async (id: string, current: boolean) => {
    await toggleReviewPublished(id, !current);
    load();
    notify.success(!current ? 'Opinia opublikowana' : 'Opinia ukryta');
  };

  const handleDelete = async (id: string) => {
    await deleteReview(id);
    load();
    notify.success('Opinia usunięta');
  };

  if (loading) return <LoadingState title="Ładowanie opinii" />;

  return (
    <div>
      <PageHeader title="Opinie użytkowników" description="Zarządzaj opiniami — publikuj, ukrywaj, usuwaj" />
      <DataTable
        rows={reviews}
        columns={[
          { id: 'user', header: 'Użytkownik', cell: (r) => <code className="text-xs">{r.user_id.slice(0, 8)}...</code> },
          {
            id: 'rating',
            header: 'Ocena',
            cell: (r) => (
              <span className="text-amber-400">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
            ),
          },
          { id: 'title', header: 'Tytuł', cell: (r) => r.title || '—' },
          { id: 'content', header: 'Treść', cell: (r) => <span className="line-clamp-2 text-sm">{r.content}</span> },
          { id: 'status', header: 'Status', cell: (r) => r.is_published ? <Badge>Opublikowana</Badge> : <Badge variant="secondary">Szkic</Badge> },
          { id: 'date', header: 'Data', cell: (r) => new Date(r.created_at).toLocaleDateString('pl-PL') },
        ]}
        rowActions={(r) => (
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleToggle(r.id, r.is_published)}>
              {r.is_published ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => handleDelete(r.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
        emptyTitle="Brak opinii"
        emptyDescription="Użytkownicy jeszcze nie dodali żadnych opinii."
      />
    </div>
  );
}
