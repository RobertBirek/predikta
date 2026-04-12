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
      // Query audit_logs for settings changes instead of non-existent app_settings_history table
      const { data } = await supabase
        .from('audit_logs')
        .select('id, action, created_at, details')
        .eq('action', 'settings.updated')
        .order('created_at', { ascending: false })
        .limit(10);

      const mapped: HistoryRow[] = (data || [])
        .filter((row) => {
          const details = row.details as Record<string, unknown> | null;
          const key = details?.key as string | undefined;
          return key && keys.includes(key);
        })
        .map((row) => {
          const details = row.details as Record<string, unknown> | null;
          return {
            id: row.id,
            setting_key: (details?.key as string) || '',
            changed_at: row.created_at,
            old_value: null,
            new_value: details?.value ?? null,
          };
        });

      setRows(mapped);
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
                <div className="mt-1 text-xs text-muted-foreground">Nowa wartość: {JSON.stringify(row.new_value)}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
