import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';

type HistoryRow = {
  id: string;
  setting_key: string;
  setting_domain: string;
  changed_at: string;
  source: string;
  old_value: unknown;
  new_value: unknown;
};

type Props = {
  /** Domain (table name) to filter by, e.g. 'smtp_settings', 'branding_settings', 'registration_settings'. */
  domain?: string;
  /** Optional list of setting keys to filter (used for app_settings domain). */
  keys?: string[];
  title?: string;
  description?: string;
  limit?: number;
};

const SOURCE_LABELS: Record<string, string> = {
  insert: 'utworzenie',
  update: 'aktualizacja',
  delete: 'usunięcie',
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  try {
    const json = JSON.stringify(value);
    return json.length > 200 ? `${json.slice(0, 200)}…` : json;
  } catch {
    return String(value);
  }
}

export function SettingsHistoryList({
  domain,
  keys,
  title = 'Historia zmian',
  description = 'Ostatnie zmiany ustawień zapisane przez system.',
  limit = 10,
}: Props) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const fetchRows = async () => {
      setLoading(true);
      let query = supabase
        .from('setting_history')
        .select('id, setting_key, setting_domain, changed_at, source, old_value, new_value')
        .order('changed_at', { ascending: false })
        .limit(limit);

      if (domain) query = query.eq('setting_domain', domain);
      if (keys && keys.length > 0) query = query.in('setting_key', keys);

      const { data } = await query;
      if (!cancelled) {
        setRows((data || []) as HistoryRow[]);
        setLoading(false);
      }
    };
    fetchRows();
    return () => {
      cancelled = true;
    };
  }, [domain, keys, limit]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak historii zmian.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.id} className="rounded-md border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium">{row.setting_key}</div>
                  <div className="text-xs text-muted-foreground">
                    {SOURCE_LABELS[row.source] ?? row.source} · {new Date(row.changed_at).toLocaleString('pl-PL')}
                  </div>
                </div>
                <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    <span className="font-medium text-foreground">Poprzednia: </span>
                    <span className="break-all">{formatValue(row.old_value)}</span>
                  </div>
                  <div>
                    <span className="font-medium text-foreground">Nowa: </span>
                    <span className="break-all">{formatValue(row.new_value)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
