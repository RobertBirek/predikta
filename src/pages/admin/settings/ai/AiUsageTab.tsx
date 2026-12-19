import { ActivitySummary } from './components/ActivitySummary';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table';
import { PageHeader } from '@/features/shared/ui/PageHeader';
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

  const { data: usage, isLoading, isError } = useQuery({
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

  if (isError) return <p role="alert">Nie udało się pobrać zużycia AI. Sprawdź uprawnienia i ponów próbę.</p>;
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
        description="Koszty szacowane według zapisanych stawek i kursów. Budżet dotyczy bieżącego miesiąca."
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

      {usage && <ActivitySummary usage={usage} />}
      {providerRows.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-8 w-8" />}
          title="Brak zarejestrowanego zużycia"
          description="Gdy aplikacje zaczną raportować zużycie (ingestion) lub po synchronizacji z providerem, dane pojawią się tutaj."
        />
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-base">Providerzy</CardTitle></CardHeader>
          <CardContent>
            <Accordion type="multiple" defaultValue={[providerRows[0].provider_id]} className="space-y-2">
              {providerRows.map((r) => {
                const models = modelRows.filter((m) => m.provider_id === r.provider_id);
                return (
                  <AccordionItem key={r.provider_id} value={r.provider_id} className="rounded-md border px-3">
                    <AccordionTrigger className="hover:no-underline">
                      <div className="flex w-full items-center justify-between gap-4 pr-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate font-medium">{r.provider?.name ?? r.provider_id}</span>
                          {r.provider && (
                            <Badge variant="outline" className="hidden sm:inline-flex">
                              {BILLING_MODE_LABELS[r.provider.billing_mode as BillingMode]}
                            </Badge>
                          )}
                          <span className="hidden text-xs text-muted-foreground md:inline">{models.length} modeli</span>
                        </div>
                        <div className="flex items-center gap-4 text-xs tabular-nums text-muted-foreground">
                          <span className="hidden lg:inline">↓ {formatTokens(r.input_tokens)} · ↑ {formatTokens(r.output_tokens)}</span>
                          <span className="text-sm font-semibold text-foreground">{formatPln(r.cost_pln)}</span>
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent>
                      {r.provider && r.provider.budget_monthly_pln > 0 && (
                        <div className="mb-3 max-w-xs">
                          <BudgetUsageBar used={r.provider.budget_used_pln} budget={r.provider.budget_monthly_pln} threshold={r.provider.budget_warning_threshold} currency="PLN" />
                        </div>
                      )}
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Model</TableHead>
                            <TableHead className="text-right">Wejście</TableHead>
                            <TableHead className="text-right">Wyjście</TableHead>
                            <TableHead className="hidden text-right lg:table-cell">Zapytania</TableHead>
                            <TableHead className="text-right">Koszt (PLN)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {models.length === 0 ? (
                            <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Brak danych per model</TableCell></TableRow>
                          ) : models.map((m) => (
                            <TableRow key={m.model_id}>
                              <TableCell className="font-medium">{m.model_id}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatTokens(m.input_tokens)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatTokens(m.output_tokens)}</TableCell>
                              <TableCell className="hidden text-right tabular-nums lg:table-cell">{formatTokens(m.requests)}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums">{formatPln(m.cost_pln)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
