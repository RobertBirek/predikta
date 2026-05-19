import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Pencil, Plug, RefreshCw, Power, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { PermissionGate } from '@/features/shared/auth/PermissionGate';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import {
  getAiProvider,
  deleteAiProvider,
  updateAiProvider,
  testAiProviderConnection,
  syncAiProviderModels,
  adaptSafeToProvider,
} from '@/lib/aiProvidersApi';
import {
  BUDGET_OVERFLOW_LABELS,
  MODEL_LIFECYCLE_LABELS,
  PRICING_UNIT_LABELS,
  PROVIDER_TYPE_LABELS,
  SYNC_JOB_STATUS_LABELS,
  SYNC_JOB_TYPE_LABELS,
  SYNC_SCHEDULE_LABELS,
} from '@/features/ai-providers/constants';

import { BudgetUsageBar } from './components/BudgetUsageBar';
import { ConnectionStatusCard } from './components/ConnectionStatusCard';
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
  const [confirm, setConfirm] = useState<CriticalType | null>(null);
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

  const deleteMutation = useMutation({
    mutationFn: () => deleteAiProvider(providerId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      toast.success('Provider został usunięty.');
      navigate('/admin/settings/ai/providers');
    },
    onError: (e: Error) => toast.error(`Błąd usuwania: ${e.message}`),
  });

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => updateAiProvider(providerId!, { is_enabled: enabled }),
    onSuccess: (_data, enabled) => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers', providerId] });
      toast.success(enabled ? 'Provider włączony.' : 'Provider wyłączony.');
      setConfirm(null);
    },
    onError: (e: Error) => toast.error(`Błąd: ${e.message}`),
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
          toast.success(`Synchronizacja ukończona. Nowe: ${r.models_added ?? 0}, zaktualizowane: ${r.models_updated ?? 0}.`);
        })
        .catch((e: Error) => toast.error(`Błąd synchronizacji: ${e.message}`))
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
          toast.success(`Połączenie działa. Opóźnienie: ${res.latency_ms ?? '—'} ms.`);
        } else {
          toast.error(`Test nieudany: ${res.error_message ?? res.status}.`);
        }
      })
      .catch((e: Error) => toast.error(`Błąd testu: ${e.message}`))
      .finally(() => setTesting(false));
  };

  if (isLoading) {
    return (
      <>
        <PageHeader title="Provider AI" />
        <LoadingState />
      </>
    );
  }

  if (isError || !provider) {
    return (
      <>
        <PageHeader title="Provider AI" />
        <ErrorState
          title="Nie udało się pobrać providera"
          action={<Button onClick={() => refetch()}>Spróbuj ponownie</Button>}
        />
      </>
    );
  }

  const confirmMeta: Record<CriticalType, { title: string; description: string; label: string; variant: 'default' | 'destructive' }> = {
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
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/admin/settings/ai/providers')}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Lista
            </Button>
            <PermissionGate requireAdmin>
              <Button variant="outline" onClick={() => navigate(`/admin/settings/ai/providers/${provider.id}/edit`)}>
                <Pencil className="mr-2 h-4 w-4" /> Edytuj
              </Button>
              <Button variant="outline" onClick={handleTest} disabled={testing}>
                <Plug className="mr-2 h-4 w-4" /> {testing ? 'Testowanie…' : 'Testuj'}
              </Button>
              <Button variant="outline" onClick={() => setConfirm('sync')} disabled={syncing}>
                <RefreshCw className="mr-2 h-4 w-4" /> {syncing ? 'Synchronizacja…' : 'Sync'}
              </Button>
              {provider.is_enabled ? (
                <Button variant="outline" onClick={() => setConfirm('disable')}>
                  <Power className="mr-2 h-4 w-4" /> Wyłącz
                </Button>
              ) : (
                <Button variant="outline" onClick={() => toggleMutation.mutate(true)}>
                  <Power className="mr-2 h-4 w-4" /> Włącz
                </Button>
              )}
              <Button variant="destructive" onClick={() => setConfirm('delete')}>
                <Trash2 className="mr-2 h-4 w-4" /> Usuń
              </Button>
            </PermissionGate>
          </div>
        }
      />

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
              Twardy limit zostanie wykorzystany przez przyszłe moduły AI. Na tym etapie dotyczy wyłącznie konfiguracji providera.
            </p>
          </SettingsSection>
        </TabsContent>

        <TabsContent value="models">
          <SettingsSection title="Modele providera" description="Konfiguracja modeli. Uruchom synchronizację, aby pobrać aktualną listę.">
            {models.length === 0 ? (
              <EmptyState title="Brak modeli" description="Uruchom synchronizację, aby pobrać listę dostępnych modeli." />
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Model ID</TableHead>
                      <TableHead>Nazwa</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Context</TableHead>
                      <TableHead className="text-right">Max output</TableHead>
                      <TableHead>Możliwości</TableHead>
                      <TableHead>Ostatnia akt.</TableHead>
                      <TableHead>Domyślny</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {models.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="font-mono text-xs">{m.model_id}</TableCell>
                        <TableCell>{m.display_name}</TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {MODEL_LIFECYCLE_LABELS[m.lifecycle_status as keyof typeof MODEL_LIFECYCLE_LABELS] ?? m.lifecycle_status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{m.context_window?.toLocaleString('pl-PL') ?? '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.max_output_tokens?.toLocaleString('pl-PL') ?? '—'}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {m.supports_tools && <Badge variant="outline" className="text-[10px]">tools</Badge>}
                            {m.supports_json && <Badge variant="outline" className="text-[10px]">json</Badge>}
                            {m.supports_vision && <Badge variant="outline" className="text-[10px]">vision</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatDate(m.last_seen_at)}</TableCell>
                        <TableCell>{m.is_default && <Badge>Domyślny</Badge>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </SettingsSection>
        </TabsContent>

        <TabsContent value="sync">
          <SettingsSection title="Historia synchronizacji" description="Ostatnie joby synchronizacji uruchomione dla tego providera.">
            {jobs.length === 0 ? (
              <EmptyState title="Brak historii" description="Nie uruchomiono jeszcze żadnej synchronizacji dla tego providera." />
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
                          <TableCell><Badge variant={cfg.tone}>{cfg.label}</Badge></TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(j.started_at)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(j.finished_at ?? null)}</TableCell>
                          <TableCell className="max-w-[280px] truncate text-xs text-destructive" title={j.error_message ?? ''}>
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
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title={confirm ? confirmMeta[confirm].title : ''}
        description={confirm ? confirmMeta[confirm].description : ''}
        confirmLabel={confirm ? confirmMeta[confirm].label : 'Potwierdź'}
        confirmVariant={confirm ? confirmMeta[confirm].variant : 'destructive'}
        onConfirm={handleConfirm}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words">{value}</dd>
    </div>
  );
}

// Cennik (zakładka) usunięta — sync_pricing zwraca tylko notę o wpisie ręcznym.
// Tabela cennika zostanie dodana gdy backend będzie posiadał realne dane.
void PRICING_UNIT_LABELS; // suppress unused import warning until pricing tab is implemented
