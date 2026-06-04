import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { DataTable } from '@/features/shared/table/DataTable';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { BarChart3 } from 'lucide-react';
import { getUsageSummary, listAiProviders, adaptSafeToProvider } from '@/lib/aiProvidersApi';
import { BILLING_MODE_LABELS } from '@/features/ai-providers/constants';
import { BudgetUsageBar } from './components/BudgetUsageBar';
import { formatTokens, formatPln } from './components/format';
import type { AiProvider, BillingMode } from '@/features/ai-providers/types';

type Totals = {
  input_tokens: number; output_tokens: number; requests: number;
  credits_used: number; cost_pln: number;
};

const RANGE_DAYS: Record<string, number | null> = { all: null, '30d': 30, '7d': 7, '24h': 1 };

function aggregateEvents(events: Array<Record<string, unknown>>) {
  const byProvider = new Map<string, Totals>();
  const byModel = new Map<string, Totals & { provider_id: string; model_id: string }>();
  for (const e of events) {
    const pid = String(e.provider_id);
    const mid = String(e.model_id);
    const add = (t: Totals) => ({
      input_tokens: t.input_tokens + Number(e.input_tokens ?? 0),
      output_tokens: t.output_tokens + Number(e.output_tokens ?? 0),
      requests: t.requests + Number(e.requests ?? 0),
      credits_used: t.credits_used + Number(e.credits_used ?? 0),
      cost_pln: t.cost_pln + Number(e.cost_pln ?? 0),
    });
    const empty: Totals = { input_tokens: 0, output_tokens: 0, requests: 0, credits_used: 0, cost_pln: 0 };
    byProvider.set(pid, add(byProvider.get(pid) ?? empty));
    const mkey = `${pid}::${mid}`;
    byModel.set(mkey, { provider_id: pid, model_id: mid, ...add(byModel.get(mkey) ?? empty) });
  }
  return { byProvider, byModel };
}

export default function AiUsageTab() {
  const [range, setRange] = useState<string>('all');
  const days = RANGE_DAYS[range];
  const fromIso = days ? new Date(Date.now() - days * 86400000).toISOString() : undefined;

  const { data: usage, isLoading } = useQuery({
    queryKey: ['ai-usage-summary', range],
    queryFn: () => getUsageSummary(fromIso ? { from: fromIso } : undefined),
  });
  const { data: providersData } = useQuery({
    queryKey: ['ai-providers', 'list'],
    queryFn: () => listAiProviders(),
  });

  const providers: AiProvider[] = useMemo(
    () => (providersData?.data ?? []).map((p) => adaptSafeToProvider(p)),
    [providersData],
  );
  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);

  const { providerTotals, modelTotals } = useMemo(() => {
    if (usage?.ranged) {
      const agg = aggregateEvents(usage.events);
      return {
        providerTotals: Array.from(agg.byProvider.entries()).map(([provider_id, t]) => ({ provider_id, ...t })),
        modelTotals: Array.from(agg.byModel.values()),
      };
    }
    return {
      providerTotals: (usage?.by_provider ?? []).map((u) => ({
        provider_id: u.provider_id,
        input_tokens: Number(u.input_tokens ?? 0),
        output_tokens: Number(u.output_tokens ?? 0),
        requests: Number(u.requests ?? 0),
        credits_used: Number(u.credits_used ?? 0),
        cost_pln: Number(u.cost_pln ?? 0),
      })),
      modelTotals: (usage?.by_model ?? []).map((u) => ({
        provider_id: u.provider_id,
        model_id: u.model_id,
        input_tokens: Number(u.input_tokens ?? 0),
        output_tokens: Number(u.output_tokens ?? 0),
        requests: Number(u.requests ?? 0),
        credits_used: Number(u.credits_used ?? 0),
        cost_pln: Number(u.cost_pln ?? 0),
      })),
    };
  }, [usage]);

  const grand = useMemo(() => providerTotals.reduce(
    (acc, t) => ({
      input: acc.input + t.input_tokens,
      output: acc.output + t.output_tokens,
      pln: acc.pln + t.cost_pln,
    }),
    { input: 0, output: 0, pln: 0 },
  ), [providerTotals]);

  if (isLoading) {
    return (<><PageHeader title="Zużycie" description="Tokeny, kredyty i koszty modeli AI — wszystko przeliczane na PLN." showBreadcrumbs={false} /><LoadingState /></>);
  }

  const providerRows = providerTotals
    .map((t) => ({ ...t, provider: providerById.get(t.provider_id) }))
    .sort((a, b) => b.cost_pln - a.cost_pln);

  const modelRows = modelTotals
    .map((t) => ({ ...t, provider: providerById.get(t.provider_id) }))
    .sort((a, b) => b.cost_pln - a.cost_pln);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Zużycie"
        description="Tokeny, kredyty i koszty modeli AI — sumowane per provider i przeliczane na PLN."
        showBreadcrumbs={false}
        actions={
          <Select value={range} onValueChange={setRange}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Cały okres</SelectItem>
              <SelectItem value="30d">Ostatnie 30 dni</SelectItem>
              <SelectItem value="7d">Ostatnie 7 dni</SelectItem>
              <SelectItem value="24h">Ostatnie 24 h</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-normal text-muted-foreground">Tokeny wejściowe</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{formatTokens(grand.input)}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-normal text-muted-foreground">Tokeny wyjściowe</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{formatTokens(grand.output)}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-normal text-muted-foreground">Koszt łącznie</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{formatPln(grand.pln)}</CardContent></Card>
      </div>

      {providerRows.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-8 w-8" />}
          title="Brak zarejestrowanego zużycia"
          description="Gdy aplikacje zaczną raportować zużycie (ingestion) lub po synchronizacji z providerem, dane pojawią się tutaj."
        />
      ) : (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">Per provider</CardTitle></CardHeader>
            <CardContent>
              <DataTable
                rows={providerRows}
                searchableText={(r) => r.provider?.name ?? r.provider_id}
                searchPlaceholder="Szukaj providera..."
                columns={[
                  { id: 'name', header: 'Provider', sortable: true, accessor: (r) => r.provider?.name ?? r.provider_id, cell: (r) => <span className="font-medium">{r.provider?.name ?? '—'}</span> },
                  { id: 'billing', header: 'Rozliczenie', className: 'hidden md:table-cell', cell: (r) => r.provider ? <Badge variant="outline">{BILLING_MODE_LABELS[r.provider.billing_mode as BillingMode]}</Badge> : '—' },
                  { id: 'in', header: 'Wejście', sortable: true, accessor: (r) => r.input_tokens, cell: (r) => <span className="tabular-nums">{formatTokens(r.input_tokens)}</span> },
                  { id: 'out', header: 'Wyjście', sortable: true, accessor: (r) => r.output_tokens, cell: (r) => <span className="tabular-nums">{formatTokens(r.output_tokens)}</span> },
                  { id: 'req', header: 'Zapytania', className: 'hidden lg:table-cell', sortable: true, accessor: (r) => r.requests, cell: (r) => <span className="tabular-nums">{formatTokens(r.requests)}</span> },
                  { id: 'credits', header: 'Kredyty', className: 'hidden lg:table-cell', sortable: true, accessor: (r) => r.credits_used, cell: (r) => <span className="tabular-nums">{r.credits_used ? r.credits_used.toFixed(2) : '—'}</span> },
                  { id: 'cost', header: 'Koszt (PLN)', sortable: true, accessor: (r) => r.cost_pln, cell: (r) => <span className="font-medium tabular-nums">{formatPln(r.cost_pln)}</span> },
                  { id: 'budget', header: 'Budżet', cell: (r) => r.provider ? <BudgetUsageBar used={r.cost_pln} budget={r.provider.budget_monthly_pln} threshold={r.provider.budget_warning_threshold} currency="PLN" compact /> : '—' },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Per model</CardTitle></CardHeader>
            <CardContent>
              <DataTable
                rows={modelRows}
                searchableText={(r) => `${r.provider?.name ?? ''} ${r.model_id}`}
                searchPlaceholder="Szukaj modelu..."
                columns={[
                  { id: 'model', header: 'Model', sortable: true, accessor: (r) => r.model_id, cell: (r) => <div><div className="font-medium">{r.model_id}</div><div className="text-xs text-muted-foreground">{r.provider?.name ?? '—'}</div></div> },
                  { id: 'in', header: 'Wejście', sortable: true, accessor: (r) => r.input_tokens, cell: (r) => <span className="tabular-nums">{formatTokens(r.input_tokens)}</span> },
                  { id: 'out', header: 'Wyjście', sortable: true, accessor: (r) => r.output_tokens, cell: (r) => <span className="tabular-nums">{formatTokens(r.output_tokens)}</span> },
                  { id: 'req', header: 'Zapytania', className: 'hidden lg:table-cell', sortable: true, accessor: (r) => r.requests, cell: (r) => <span className="tabular-nums">{formatTokens(r.requests)}</span> },
                  { id: 'cost', header: 'Koszt (PLN)', sortable: true, accessor: (r) => r.cost_pln, cell: (r) => <span className="font-medium tabular-nums">{formatPln(r.cost_pln)}</span> },
                ]}
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
