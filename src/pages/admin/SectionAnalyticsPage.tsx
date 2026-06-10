import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Card } from '@/components/ui/card';
import { fetchSectionAnalytics } from '@/features/section-analytics/api';
import { fetchSections } from '@/features/landing/api';
import { getSectionLabel } from '@/features/landing/registry';
import type { SectionPage } from '@/features/landing/types';

export default function SectionAnalyticsPage() {
  const [data, setData] = useState<Record<string, { views: number; clicks: number }>>({});
  const [sections, setSections] = useState<{ id: string; page: string; section_type: string }[]>([]);

  useEffect(() => {
    Promise.all([
      fetchSectionAnalytics(),
      ...(['home', 'features', 'pricing', 'contact'] as SectionPage[]).map((p) => fetchSections(p)),
    ]).then(([analytics, ...sectionLists]) => {
      setData(analytics);
      setSections(sectionLists.flat());
    });
  }, []);

  return (
    <div>
      <PageHeader title="Analityka sekcji" description="Wyświetlenia i kliknięcia sekcji na stronie" />
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => {
          const stats = data[s.id] || { views: 0, clicks: 0 };
          return (
            <Card key={s.id} className="p-4">
              <p className="text-sm font-medium">{getSectionLabel(s.section_type)}</p>
              <p className="text-xs text-muted-foreground mb-3">{s.page}</p>
              <div className="flex gap-4 text-sm">
                <span className="text-muted-foreground">Wyświetlenia: <strong>{stats.views}</strong></span>
                <span className="text-muted-foreground">Kliknięcia: <strong>{stats.clicks}</strong></span>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
