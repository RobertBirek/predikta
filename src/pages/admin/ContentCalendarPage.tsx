import { useState, useEffect } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { supabase } from '@/integrations/supabase/client';
import { CalendarDays } from 'lucide-react';

type CalendarItem = {
  id: string;
  type: 'blog' | 'section';
  title: string;
  publishAt: string;
  status: string;
};

export default function ContentCalendarPage() {
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from('blog_posts').select('id, title, published_at, is_published').gte('published_at', new Date().toISOString().slice(0, 10)),
      supabase.from('landing_sections').select('id, section_type, publish_at, is_published').not('publish_at', 'is', null).gte('publish_at', new Date().toISOString().slice(0, 10)),
    ]).then(([blogRes, sectionRes]) => {
      const blog: CalendarItem[] = ((blogRes.data as { id: string; title: string; published_at: string; is_published: boolean }[]) || []).map((b) => ({
        id: b.id,
        type: 'blog' as const,
        title: b.title,
        publishAt: b.published_at,
        status: b.is_published ? 'Opublikowany' : 'Szkic',
      }));
      const section: CalendarItem[] = ((sectionRes.data as { id: string; section_type: string; publish_at: string; is_published: boolean }[]) || []).map((s) => ({
        id: s.id,
        type: 'section' as const,
        title: `Sekcja: ${s.section_type}`,
        publishAt: s.publish_at,
        status: s.is_published ? 'Opublikowana' : 'Szkic',
      }));
      const all = [...blog, ...section].sort((a, b) => new Date(a.publishAt).getTime() - new Date(b.publishAt).getTime());
      setItems(all);
      setLoading(false);
    });
  }, []);

  const grouped = items.reduce<Record<string, CalendarItem[]>>((acc, item) => {
    const date = item.publishAt.slice(0, 10);
    if (!acc[date]) acc[date] = [];
    acc[date].push(item);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader title="Kalendarz publikacji" description="Zaplanowane publikacje sekcji i wpisów blogowych." />
      {loading ? <LoadingState title="Ładowanie kalendarza..." /> : items.length === 0 ? (
        <EmptyState title="Brak zaplanowanych publikacji" description="Ustaw datę publikacji w sekcji lub wpisie blogowym." />
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).map(([date, dateItems]) => (
            <div key={date}>
              <div className="flex items-center gap-2 mb-3">
                <CalendarDays className="h-4 w-4" />
                <h3 className="font-semibold text-sm">{new Date(date).toLocaleDateString('pl-PL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</h3>
              </div>
              <div className="space-y-2">
                {dateItems.map((item) => (
                  <Card key={item.id} className="flex items-center justify-between p-3">
                    <div>
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{new Date(item.publishAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</p>
                    </div>
                    <Badge variant={item.type === 'blog' ? 'default' : 'secondary'}>
                      {item.type === 'blog' ? 'Blog' : 'Sekcja'}
                    </Badge>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
