import { useState, useEffect } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Card } from '@/components/ui/card';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { supabase } from '@/integrations/supabase/client';
import { Eye, MousePointerClick, Users } from 'lucide-react';
import type { PageAnalytics } from '@/features/landing/types';

export default function PageStatisticsPage() {
  const [stats, setStats] = useState<{ page: string; views: number; clicks: number; sessions: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('page_analytics').select('page, event_type, session_id').then(({ data }) => {
      if (!data) { setLoading(false); return; }
      const map = new Map<string, { views: number; clicks: number; sessions: Set<string> }>();
      for (const row of data as PageAnalytics[]) {
        if (!map.has(row.page)) map.set(row.page, { views: 0, clicks: 0, sessions: new Set() });
        const entry = map.get(row.page)!;
        if (row.event_type === 'view') entry.views++;
        if (row.event_type === 'click') entry.clicks++;
        if (row.session_id) entry.sessions.add(row.session_id);
      }
      setStats(Array.from(map.entries()).map(([page, s]) => ({ page, views: s.views, clicks: s.clicks, sessions: s.sessions.size })));
      setLoading(false);
    });
  }, []);

  const totalViews = stats.reduce((a, s) => a + s.views, 0);
  const totalClicks = stats.reduce((a, s) => a + s.clicks, 0);
  const totalSessions = stats.reduce((a, s) => a + s.sessions, 0);

  return (
    <div>
      <PageHeader title="Statystyki strony" description="Podgląd wyświetleń i kliknięć na stronach." />
      {loading ? <LoadingState title="Ładowanie statystyk..." /> : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4 flex items-center gap-3">
              <Eye className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totalViews}</p>
                <p className="text-xs text-muted-foreground">Wyświetlenia</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <MousePointerClick className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totalClicks}</p>
                <p className="text-xs text-muted-foreground">Kliknięcia</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <Users className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totalSessions}</p>
                <p className="text-xs text-muted-foreground">Sesje</p>
              </div>
            </Card>
          </div>
          <div className="grid gap-3">
            {stats.map((s) => (
              <Card key={s.page} className="p-4 flex items-center justify-between">
                <div>
                  <p className="font-medium capitalize">{s.page === 'home' ? 'Strona główna' : s.page}</p>
                  <p className="text-xs text-muted-foreground">{s.sessions} sesji</p>
                </div>
                <div className="flex gap-4 text-sm">
                  <span>{s.views} wyświetleń</span>
                  <span>{s.clicks} kliknięć</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
