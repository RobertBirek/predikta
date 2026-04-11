import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';

type HistoryRow = {
  id: string;
  setting_key: string;
  changed_at: string;
  old_value: unknown;
  new_value: unknown;
};

type Props = {
  keys: string[];
  title?: string;
};

export function SettingsHistoryList({ keys, title = 'Historia zmian ustawień' }: Props) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchRows = async () => {
      const { data } = await supabase
        .from('app_settings_history')
        .select('id, setting_key, changed_at, old_value, new_value')
        .in('setting_key', keys)
        .order('changed_at', { ascending: false })
        .limit(10);

      setRows((data || []) as HistoryRow[]);
      setLoading(false);
    };

    fetchRows();
  }, [keys]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Ostatnie zmiany krytycznych ustawień.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak historii zmian.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.id} className="rounded border p-3 text-sm">
                <div className="font-medium">{row.setting_key}</div>
                <div className="text-xs text-muted-foreground">{new Date(row.changed_at).toLocaleString('pl-PL')}</div>
                <div className="mt-1 text-xs text-muted-foreground">{JSON.stringify(row.old_value)} → {JSON.stringify(row.new_value)}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
