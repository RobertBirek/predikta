import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';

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

const IGNORED_DIFF_KEYS = new Set(['updated_at', 'created_at']);

type DiffEntry = {
  key: string;
  oldValue: unknown;
  newValue: unknown;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapAuditPayload(value: unknown): unknown {
  // audit_table_change wraps row as { old: {...}, new: {...} }; we feed each side here
  if (isPlainObject(value) && ('old' in value || 'new' in value) && Object.keys(value).length <= 2) {
    return value;
  }
  return value;
}

function extractRowSide(value: unknown, side: 'old' | 'new'): unknown {
  if (isPlainObject(value) && (side in value)) {
    return (value as Record<string, unknown>)[side];
  }
  return value;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function computeDiff(oldValue: unknown, newValue: unknown): DiffEntry[] {
  // Normalize both sides — registration/branding/smtp/auth_providers wrap rows as { old, new }
  const oldUnwrapped = unwrapAuditPayload(oldValue);
  const newUnwrapped = unwrapAuditPayload(newValue);

  const oldSide = isPlainObject(oldUnwrapped) && ('old' in oldUnwrapped || 'new' in oldUnwrapped)
    ? extractRowSide(oldUnwrapped, 'old')
    : oldUnwrapped;
  const newSide = isPlainObject(newUnwrapped) && ('old' in newUnwrapped || 'new' in newUnwrapped)
    ? extractRowSide(newUnwrapped, 'new')
    : newUnwrapped;

  // Object diff (most common case for full settings rows)
  if (isPlainObject(oldSide) || isPlainObject(newSide)) {
    const oldObj = isPlainObject(oldSide) ? oldSide : {};
    const newObj = isPlainObject(newSide) ? newSide : {};
    const allKeys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
    const entries: DiffEntry[] = [];
    for (const key of allKeys) {
      if (IGNORED_DIFF_KEYS.has(key)) continue;
      const ov = oldObj[key];
      const nv = newObj[key];
      if (!valuesEqual(ov, nv)) {
        entries.push({ key, oldValue: ov, newValue: nv });
      }
    }
    return entries.sort((a, b) => a.key.localeCompare(b.key));
  }

  // Scalar diff (e.g. app_settings.value is a primitive)
  if (!valuesEqual(oldSide, newSide)) {
    return [{ key: 'value', oldValue: oldSide, newValue: newSide }];
  }
  return [];
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'boolean') return value ? 'tak' : 'nie';
  if (typeof value === 'number') return String(value);
  try {
    const json = JSON.stringify(value);
    return json.length > 160 ? `${json.slice(0, 160)}…` : json;
  } catch {
    return String(value);
  }
}

function formatJsonBlock(value: unknown): string {
  if (value === null || value === undefined) return '—';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function HistoryItem({ row }: { row: HistoryRow }) {
  const [open, setOpen] = useState(false);
  const diff = useMemo(() => computeDiff(row.old_value, row.new_value), [row.old_value, row.new_value]);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border">
      <div className="flex items-start justify-between gap-3 p-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium truncate">{row.setting_key}</span>
            <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
              {SOURCE_LABELS[row.source] ?? row.source}
            </Badge>
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {new Date(row.changed_at).toLocaleString('pl-PL')}
          </div>
          {diff.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">Brak zmienionych pól.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {diff.slice(0, open ? diff.length : 5).map((entry) => (
                <li key={entry.key} className="text-xs">
                  <span className="font-medium text-foreground">{entry.key}:</span>{' '}
                  <span className="text-muted-foreground line-through">{formatValue(entry.oldValue)}</span>
                  <span className="mx-1 text-muted-foreground">→</span>
                  <span className="text-foreground break-all">{formatValue(entry.newValue)}</span>
                </li>
              ))}
              {!open && diff.length > 5 && (
                <li className="text-xs text-muted-foreground">+{diff.length - 5} kolejnych zmian…</li>
              )}
            </ul>
          )}
        </div>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs">
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span className="ml-1">Szczegóły</span>
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <div className="grid gap-3 border-t bg-muted/30 p-3 text-xs sm:grid-cols-2">
          <div>
            <div className="mb-1 font-medium text-foreground">Poprzednia wartość</div>
            <pre className="max-h-64 overflow-auto rounded bg-background p-2 text-[11px] leading-relaxed">
              {formatJsonBlock(row.old_value)}
            </pre>
          </div>
          <div>
            <div className="mb-1 font-medium text-foreground">Nowa wartość</div>
            <pre className="max-h-64 overflow-auto rounded bg-background p-2 text-[11px] leading-relaxed">
              {formatJsonBlock(row.new_value)}
            </pre>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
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
              <HistoryItem key={row.id} row={row} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
