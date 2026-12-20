import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { notify } from '@/features/shared/helpers/messages';
import { ArrowLeft, Eye, Pencil, Plug, RefreshCw, Power, Trash2, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { useHasPermission } from '@/hooks/useHasPermission';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import {
  getAiProvider,
  deleteAiProvider,
  updateAiProvider,
  testAiProviderConnection,
  syncAiProviderModels,
  syncAiProviderPricing,
  adaptSafeToProvider,
} from '@/lib/aiProvidersApi';
import type { AiProviderPricing } from '@/lib/aiProvidersApi';
import {
  BUDGET_OVERFLOW_LABELS,
  MODEL_LIFECYCLE_LABELS,
  PRICING_UNIT_LABELS,
  PROVIDER_TYPE_LABELS,
  SYNC_JOB_STATUS_LABELS,
  SYNC_JOB_TYPE_LABELS,
  SYNC_SCHEDULE_LABELS,
} from '@/features/ai-providers/constants';
import type { PricingUnitType } from '@/features/ai-providers/types';

import { DataTable } from '@/features/shared/table/DataTable';
import { BudgetUsageBar } from './components/BudgetUsageBar';
import { ConnectionStatusCard } from './components/ConnectionStatusCard';
import { ProviderStatusBadge } from './components/ProviderStatusBadge';
import { ProviderModelDetailsDialog } from './components/ProviderModelDetailsDialog';
import type { AiProviderModel } from '@/features/ai-providers/types';

type CriticalType = 'delete' | 'disable' | 'sync';

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export default function AiProviderDetailsPage() {
  const { providerId } = useParams<{ providerId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { allowed: canManage } = useHasPermission('ai.providers.manage');
  const { allowed: canTest } = useHasPermission('ai.providers.test');
  const { allowed: canSync } = useHasPermission('ai.providers.sync');
  const { allowed: canDelete } = useHasPermission('ai.providers.delete');
  const [confirm, setConfirm] = useState<CriticalType | null>(null);
  const [selectedModel, setSelectedModel] = useState<AiProviderModel | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['ai-providers', providerId],
    queryFn: () => getAiProvider(providerId!),
    enabled: !!providerId,
  });

  const provider = data ? adaptSafeToProvider(data.provider, data.models.length) : null;
  const models = (data?.models ?? []) as AiProviderModel[];
  const jobs = data?.sync_jobs ?? [];
  const pricing = (data?.pricing ?? []) as AiProviderPricing[];
  const pricingByModelId = pricing.reduce<Record<string, AiProviderPricing[]>>((acc, row) => {
    acc[row.model_id] = [...(acc[row.model_id] ?? []), row];
    return acc;
  }, {});
  const [syncingPricing, setSyncingPricing] = useState(false);

  const deleteMutation = useMutation({
    mutationFn: () => deleteAiProvider(providerId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      notify.success('Provider został usunięty.');
      navigate('/admin/settings/ai');
    },
    onError: (e: Error) => notify.error(`Błąd usuwania: ${e.message}`),
  });

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => updateAiProvider(providerId!, { is_enabled: enabled }),
    onSuccess: (_data, enabled) => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] });
      notify.success(enabled ? 'Provider włączony.' : 'Provider wyłączony.');
      setConfirm(null);
    },
    onError: (e: Error) => notify.error(`Błąd: ${e.message}`),
  });

  const handleConfirm = () => {
    if (!confirm || !provider) return;
    if (confirm === 'delete') deleteMutation.mutate();
    else if (confirm === 'disable') toggleMutation.mutate(false);
    else if (confirm === 'sync') {
      setSyncing(true);
      setConfirm(null);
      syncAiProviderModels(providerId!)
        .then((res) => {
          queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] });
          const r = res as { models_added?: number; models_updated?: number };
          notify.success(
            `Synchronizacja ukończona. Nowe: ${r.models_added ?? 0}, zaktualizowane: ${r.models_updated ?? 0}.`,
          );
        })
        .catch((e: Error) => notify.error(`Błąd synchronizacji: ${e.message}`))
        .finally(() => setSyncing(false));
    }
  };

  const handleTest = () => {
    if (!provider) return;
    setTesting(true);
    testAiProviderConnection(providerId!)
      .then((res) => {
        queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] });
        if (res.success) {
          notify.success(`Połączenie działa. Opóźnienie: ${res.latency_ms ?? '—'} ms.`);
        } else {
          notify.error(`Test nieudany: ${res.error_message ?? res.status}.`);
        }
      })
      .catch((e: Error) => notify.error(`Błąd testu: ${e.message}`))
      .finally(() => setTesting(false));
  };

  const handleSyncPricing = () => {
    if (!provider) return;
    setSyncingPricing(true);
    syncAiProviderPricing(providerId!)
      .then((res) => {
        queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] });
        const r = res as { pricing_added?: number; pricing_updated?: number; total?: number; error_code?: string };
        if (r.error_code === 'not_supported') {
          notify.info(`Cennik nie jest dostępny dla tego typu providera.`);
        } else {
          notify.success(
            `Cennik zsynchronizowany. Nowe: ${r.pricing_added ?? 0}, zaktualizowane: ${r.pricing_updated ?? 0}.`,
          );
        }
      })
      .catch((e: Error) => notify.error(`Błąd synchronizacji cennika: ${e.message}`))
      .finally(() => setSyncingPricing(false));
  };

  if (isLoading) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <LoadingState />
      </>
    );
  }

  if (isError || !provider) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <ErrorState
          title="Nie udało się pobrać providera"
          action={<Button onClick={() => refetch()}>Spróbuj ponownie</Button>}
        />
      </>
    );
  }

  const confirmMeta: Record<
    CriticalType,
    { title: string; description: string; label: string; variant: 'default' | 'destructive' }
  > = {
    delete: {
      title: 'Usunąć providera AI?',
      description: `Provider „${provider.name}" wraz z konfiguracją, modelami i cennikiem zostanie trwale usunięty. Operacja jest nieodwracalna.`,
      label: 'Usuń providera',
      variant: 'destructive',
    },
    disable: {
      title: 'Wyłączyć providera AI?',
      description: `Provider „${provider.name}" przestanie być dostępny dla przyszłych modułów AI. Operacja jest odwracalna.`,
      label: 'Wyłącz',
      variant: 'destructive',
    },
    sync: {
      title: 'Wymusić synchronizację modeli?',
      description: `Pobrane zostaną aktualne modele z API „${provider.name}". Modele nieobecne w odpowiedzi zostaną oznaczone jako niedostępne.`,
      label: 'Synchronizuj',
      variant: 'default',
    },
  };

  return (
    <div>
      <PageHeader
        title={provider.name}
        description={`${PROVIDER_TYPE_LABELS[provider.provider_type]} • ${provider.base_url || '—'}`}
        showBreadcrumbs={false}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/admin/settings/ai')}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Lista
            </Button>
            {(canManage || canTest || canSync || canDelete) && (
              <>
                {canManage && (
                  <Button
                    variant="outline"
                    onClick={() => navigate(`/admin/settings/ai/providers/${provider.id}/edit`)}
                  >
                    <Pencil className="mr-2 h-4 w-4" /> Edytuj
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" aria-label="Więcej akcji">
                      <MoreHorizontal className="mr-2 h-4 w-4" /> Więcej
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {canTest && (
                      <DropdownMenuItem onClick={handleTest} disabled={testing}>
                        <Plug className="mr-2 h-4 w-4" /> {testing ? 'Testowanie…' : 'Testuj połączenie'}
                      </DropdownMenuItem>
                    )}
                    {canSync && (
                      <>
                        <DropdownMenuItem onClick={() => setConfirm('sync')} disabled={syncing}>
                          <RefreshCw className="mr-2 h-4 w-4" /> {syncing ? 'Synchronizacja…' : 'Synchronizuj modele'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={handleSyncPricing} disabled={syncingPricing}>
                          <RefreshCw className="mr-2 h-4 w-4" />{' '}
                          {syncingPricing ? 'Synchronizacja cennika…' : 'Synchronizuj cennik'}
                        </DropdownMenuItem>
                      </>
                    )}
                    {canManage && (
                      <DropdownMenuItem
                        onClick={() => (provider.is_enabled ? setConfirm('disable') : toggleMutation.mutate(true))}
                      >
                        <Power className="mr-2 h-4 w-4" /> {provider.is_enabled ? 'Wyłącz' : 'Włącz'}
                      </DropdownMenuItem>
                    )}
                    {canDelete && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => setConfirm('delete')}>
                          <Trash2 className="mr-2 h-4 w-4" /> Usuń
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Status">
          <ProviderStatusBadge status={provider.status} />
        </StatTile>
        <StatTile label="Modele">
          <span className="tabular-nums">{provider.model_count}</span>
        </StatTile>
        <StatTile label="Wykorzystanie budżetu">
          <BudgetUsageBar
            used={provider.budget_monthly_pln > 0 ? provider.budget_used_pln : provider.budget_used}
            budget={provider.budget_monthly_pln || provider.budget_monthly}
            threshold={provider.budget_warning_threshold}
            currency={provider.budget_monthly_pln > 0 ? 'PLN' : provider.default_currency}
            compact
          />
        </StatTile>
        <StatTile label="Ostatnia synchronizacja">
          <span className="text-muted-foreground">
            {formatDate(provider.last_models_sync_at || provider.last_pricing_sync_at)}
          </span>
        </StatTile>
      </div>

      <Tabs defaultValue="status" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="status">Status</TabsTrigger>
          <TabsTrigger value="config">Konfiguracja</TabsTrigger>
          <TabsTrigger value="limits">Limity i budżet</TabsTrigger>
          <TabsTrigger value="models">Modele</TabsTrigger>
          <TabsTrigger value="sync">Synchronizacja</TabsTrigger>
          <TabsTrigger value="history">Historia</TabsTrigger>
        </TabsList>

        <TabsContent value="status">
          <ConnectionStatusCard connection={provider.connection} />
        </TabsContent>

        <TabsContent value="config">
          <SettingsSection title="Dane konfiguracji" description="Sekret jest widoczny wyłącznie jako maska.">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Row label="Typ" value={PROVIDER_TYPE_LABELS[provider.provider_type]} />
              <Row label="Base URL" value={provider.base_url || '—'} />
              <Row label="Sekret" value={provider.masked_secret ?? 'Brak'} />
              <Row label="Organization ID" value={provider.organization_id || '—'} />
              <Row label="Project ID" value={provider.project_id || '—'} />
              <Row label="Workspace ID" value={provider.workspace_id || '—'} />
              <Row label="Region" value={provider.region || '—'} />
              <Row label="Deployment" value={provider.deployment_name || '—'} />
              <Row label="Harmonogram sync" value={SYNC_SCHEDULE_LABELS[provider.sync_schedule]} />
              <Row label="Włączony" value={provider.is_enabled ? 'Tak' : 'Nie'} />
            </dl>
            {provider.description && (
              <p className="mt-3 rounded-md border bg-muted/30 p-3 text-sm">{provider.description}</p>
            )}
          </SettingsSection>
        </TabsContent>

        <TabsContent value="limits">
          <SettingsSection title="Limity i budżet">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Budżet w walucie bazowej</p>
                <BudgetUsageBar
                  used={provider.budget_used}
                  budget={provider.budget_monthly}
                  threshold={provider.budget_warning_threshold}
                  currency={provider.default_currency}
                />
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">Budżet w PLN</p>
                <BudgetUsageBar
                  used={provider.budget_used_pln}
                  budget={provider.budget_monthly_pln}
                  threshold={provider.budget_warning_threshold}
                  currency="PLN"
                />
              </div>
              <Row label="Próg ostrzeżenia" value={`${provider.budget_warning_threshold}%`} />
              <Row label="Tryb po przekroczeniu" value={BUDGET_OVERFLOW_LABELS[provider.budget_overflow_mode]} />
            </div>
            <p className="mt-3 rounded-md border border-amber-300/40 bg-amber-50/40 p-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              Przed wysłaniem zapytania system sprawdza twardy limit i rezerwuje środki. Kwota w PLN ma pierwszeństwo.
              Wykresy pokazują rozliczone koszty. Wartość w walucie bazowej zależy od aktualnego kursu.
            </p>
          </SettingsSection>
        </TabsContent>

        <TabsContent value="models">
          <SettingsSection title="Modele providera" description="Modele, ich możliwości i cennik per model.">
            {models.length === 0 ? (
              <EmptyState
                title="Brak modeli"
                description="Uruchom synchronizację, aby pobrać listę dostępnych modeli."
              />
            ) : (
              <div className="min-w-0 max-w-full">
                <DataTable<AiProviderModel>
                  rows={models}
                  searchableText={(m) => `${m.model_id} ${m.display_name}`}
                  searchPlaceholder="Szukaj po ID lub nazwie modelu..."
                  columns={[
                    {
                      id: 'model_id',
                      header: 'Model ID',
                      sortable: true,
                      className: 'w-[220px] max-w-[220px]',
                      accessor: (m) => m.model_id,
                      cell: (m) => (
                        <span className="block max-w-[210px] truncate font-mono text-xs" title={m.model_id}>
                          {m.model_id}
                        </span>
                      ),
                    },
                    {
                      id: 'display_name',
                      header: 'Nazwa',
                      sortable: true,
                      className: 'w-[180px] max-w-[180px]',
                      accessor: (m) => m.display_name,
                      cell: (m) => (
                        <span className="block max-w-[170px] truncate" title={m.display_name || m.model_id}>
                          {m.display_name || m.model_id}
                        </span>
                      ),
                    },
                    {
                      id: 'status',
                      header: 'Status',
                      sortable: true,
                      className: 'hidden md:table-cell',
                      accessor: (m) => m.lifecycle_status,
                      cell: (m) => (
                        <Badge variant="outline">
                          {MODEL_LIFECYCLE_LABELS[m.lifecycle_status as keyof typeof MODEL_LIFECYCLE_LABELS] ??
                            m.lifecycle_status}
                        </Badge>
                      ),
                    },
                    {
                      id: 'pricing_input',
                      header: 'Input',
                      className: 'text-right',
                      accessor: (m) => getPrice(pricingByModelId[m.model_id], 'input_token')?.price ?? null,
                      cell: (m) => <PriceCell row={getPrice(pricingByModelId[m.model_id], 'input_token')} />,
                    },
                    {
                      id: 'pricing_output',
                      header: 'Output',
                      className: 'text-right',
                      accessor: (m) => getPrice(pricingByModelId[m.model_id], 'output_token')?.price ?? null,
                      cell: (m) => <PriceCell row={getPrice(pricingByModelId[m.model_id], 'output_token')} />,
                    },
                    {
                      id: 'pricing_cache',
                      header: 'Cache',
                      className: 'hidden text-right xl:table-cell',
                      accessor: (m) => getPrice(pricingByModelId[m.model_id], 'cached_input_token')?.price ?? null,
                      cell: (m) => <PriceCell row={getPrice(pricingByModelId[m.model_id], 'cached_input_token')} />,
                    },
                    {
                      id: 'context',
                      header: 'Context',
                      sortable: true,
                      className: 'hidden text-right lg:table-cell',
                      accessor: (m) => m.context_window ?? null,
                      cell: (m) => (
                        <span className="tabular-nums">{m.context_window?.toLocaleString('pl-PL') ?? '—'}</span>
                      ),
                    },
                    {
                      id: 'max_output',
                      header: 'Max output',
                      sortable: true,
                      className: 'hidden text-right xl:table-cell',
                      accessor: (m) => m.max_output_tokens ?? null,
                      cell: (m) => (
                        <span className="tabular-nums">{m.max_output_tokens?.toLocaleString('pl-PL') ?? '—'}</span>
                      ),
                    },
                    {
                      id: 'caps',
                      header: 'Możliwości',
                      className: 'hidden lg:table-cell',
                      cell: (m) => (
                        <div className="flex max-w-[180px] flex-wrap gap-1">
                          {m.supports_tools && (
                            <Badge variant="outline" className="text-[10px]">
                              tools
                            </Badge>
                          )}
                          {m.supports_json && (
                            <Badge variant="outline" className="text-[10px]">
                              json
                            </Badge>
                          )}
                          {m.supports_vision && (
                            <Badge variant="outline" className="text-[10px]">
                              vision
                            </Badge>
                          )}
                          {m.reasoning_supported && (
                            <Badge variant="outline" className="text-[10px]">
                              reasoning
                            </Badge>
                          )}
                          {m.cache_supported && (
                            <Badge variant="outline" className="text-[10px]">
                              cache
                            </Badge>
                          )}
                          {m.speed_tier && (
                            <Badge variant="outline" className="text-[10px]">
                              {m.speed_tier}
                            </Badge>
                          )}
                        </div>
                      ),
                    },
                    {
                      id: 'io',
                      header: 'I/O',
                      className: 'hidden 2xl:table-cell',
                      cell: (m) => (
                        <span className="text-xs text-muted-foreground">
                          {formatModalities(m.input_modalities?.length ? m.input_modalities : m.modalities)}
                          {' → '}
                          {formatModalities(m.output_modalities?.length ? m.output_modalities : m.modalities)}
                        </span>
                      ),
                    },
                    {
                      id: 'last_seen',
                      header: 'Ostatnia akt.',
                      sortable: true,
                      className: 'hidden 2xl:table-cell',
                      accessor: (m) => m.last_seen_at,
                      cell: (m) => <span className="text-xs text-muted-foreground">{formatDate(m.last_seen_at)}</span>,
                    },
                    {
                      id: 'default',
                      header: 'Domyślny',
                      className: 'hidden md:table-cell',
                      cell: (m) => (m.is_default ? <Badge>Domyślny</Badge> : null),
                    },
                    {
                      id: 'actions',
                      header: '',
                      className: 'text-right',
                      cell: (m) => (
                        <Button variant="outline" size="sm" onClick={() => setSelectedModel(m)}>
                          <Eye className="mr-2 h-4 w-4" /> Podgląd
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            )}
          </SettingsSection>
        </TabsContent>

        <TabsContent value="sync">
          <SettingsSection
            title="Historia synchronizacji"
            description="Ostatnie joby synchronizacji uruchomione dla tego providera."
          >
            {jobs.length === 0 ? (
              <EmptyState
                title="Brak historii"
                description="Nie uruchomiono jeszcze żadnej synchronizacji dla tego providera."
              />
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Typ</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Start</TableHead>
                      <TableHead>Koniec</TableHead>
                      <TableHead>Błąd</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jobs.map((j) => {
                      const statusKey = j.status as keyof typeof SYNC_JOB_STATUS_LABELS;
                      const jobTypeKey = j.job_type as keyof typeof SYNC_JOB_TYPE_LABELS;
                      const cfg = SYNC_JOB_STATUS_LABELS[statusKey] ?? { label: j.status, tone: 'outline' as const };
                      return (
                        <TableRow key={j.id}>
                          <TableCell>{SYNC_JOB_TYPE_LABELS[jobTypeKey] ?? j.job_type}</TableCell>
                          <TableCell>
                            <Badge variant={cfg.tone}>{cfg.label}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(j.started_at)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(j.finished_at ?? null)}
                          </TableCell>
                          <TableCell
                            className="max-w-[280px] truncate text-xs text-destructive"
                            title={j.error_message ?? ''}
                          >
                            {j.error_message ?? '—'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </SettingsSection>
        </TabsContent>

        <TabsContent value="history">
          <SettingsHistoryList
            domain="ai_providers"
            title="Historia zmian"
            description="Zmiany konfiguracji providera zapisane przez system."
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm ? confirmMeta[confirm].title : ''}
        description={confirm ? confirmMeta[confirm].description : ''}
        confirmLabel={confirm ? confirmMeta[confirm].label : 'Potwierdź'}
        confirmVariant={confirm ? confirmMeta[confirm].variant : 'destructive'}
        onConfirm={handleConfirm}
      />
      <ProviderModelDetailsDialog
        open={!!selectedModel}
        onOpenChange={(open) => {
          if (!open) setSelectedModel(null);
        }}
        model={selectedModel}
        pricingComplete={data?.pricingComplete === true && !isError}
        pricing={selectedModel ? (pricingByModelId[selectedModel.model_id] ?? []) : []}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] })}
      />
    </div>
  );
}

function getPrice(rows: AiProviderPricing[] | undefined, unitType: PricingUnitType) {
  return rows?.find((row) => row.unit_type === unitType);
}

function PriceCell({ row }: { row?: AiProviderPricing }) {
  if (!row) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="tabular-nums" title={`${PRICING_UNIT_LABELS[row.unit_type]} • ${row.currency}`}>
      {row.price.toLocaleString('pl-PL', { maximumFractionDigits: 6 })} {row.currency}
    </span>
  );
}

function formatModalities(values: string[] | undefined) {
  return values?.length ? values.join(', ') : '—';
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words">{value}</dd>
    </div>
  );
}

function StatTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1.5 text-sm font-medium">{children}</div>
    </div>
  );
}
