import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Pencil, Plug, RefreshCw, KeyRound, Power, Trash2, Eraser } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { getProvider, listModels, listPricing, listSyncJobs } from '@/features/ai-providers/mockApi';
import {
  BUDGET_OVERFLOW_LABELS,
  MODEL_LIFECYCLE_LABELS,
  PRICING_SOURCE_LABELS,
  PRICING_UNIT_LABELS,
  PROVIDER_TYPE_LABELS,
  SYNC_JOB_STATUS_LABELS,
  SYNC_JOB_TYPE_LABELS,
  SYNC_SCHEDULE_LABELS,
} from '@/features/ai-providers/constants';
import { ProviderStatusBadge } from './components/ProviderStatusBadge';
import { BudgetUsageBar } from './components/BudgetUsageBar';
import { ConnectionStatusCard } from './components/ConnectionStatusCard';

type CriticalType = 'delete' | 'disable' | 'rotate' | 'sync' | 'clear_data';

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export default function AiProviderDetailsPage() {
  const { providerId } = useParams<{ providerId: string }>();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<CriticalType | null>(null);

  const { data: provider, isLoading, isError, refetch } = useQuery({
    queryKey: ['ai-providers', providerId],
    queryFn: () => getProvider(providerId!),
    enabled: !!providerId,
  });

  const { data: models = [] } = useQuery({
    queryKey: ['ai-providers', providerId, 'models'],
    queryFn: () => listModels(providerId!),
    enabled: !!providerId,
  });

  const { data: pricing = [] } = useQuery({
    queryKey: ['ai-providers', providerId, 'pricing'],
    queryFn: () => listPricing(providerId!),
    enabled: !!providerId,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['ai-providers', providerId, 'jobs'],
    queryFn: () => listSyncJobs(providerId!),
    enabled: !!providerId,
  });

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

  const handleConfirm = () => {
    const map: Record<CriticalType, string> = {
      delete: `Provider „${provider.name}" został usunięty (mock).`,
      disable: `Provider „${provider.name}" został wyłączony (mock).`,
      rotate: `Sekret providera „${provider.name}" został zrotowany (mock).`,
      sync: `Wymuszono synchronizację providera „${provider.name}" (mock).`,
      clear_data: `Wyczyszczono modele i cennik providera „${provider.name}" (mock).`,
    };
    toast.success(map[confirm!]);
    if (confirm === 'delete') navigate('/admin/settings/ai/providers');
    setConfirm(null);
  };

  const confirmMeta: Record<CriticalType, { title: string; description: string; label: string; variant: 'default' | 'destructive' }> = {
    delete: {
      title: 'Usunąć providera AI?',
      description: `Provider „${provider.name}" wraz z konfiguracją, modelami i cennikiem zostanie trwale usunięty. Operacja jest nieodwracalna. Przyszłe moduły AI utracą do niego dostęp.`,
      label: 'Usuń providera',
      variant: 'destructive',
    },
    disable: {
      title: 'Wyłączyć providera AI?',
      description: `Provider „${provider.name}" przestanie być dostępny dla przyszłych modułów AI. Operacja jest odwracalna.`,
      label: 'Wyłącz',
      variant: 'destructive',
    },
    rotate: {
      title: 'Zrotować klucz API providera?',
      description: `Nowy sekret zastąpi obecny. Stary klucz przestanie działać natychmiast. Operacja jest nieodwracalna — upewnij się, że masz nowy klucz pod ręką.`,
      label: 'Zrotuj klucz',
      variant: 'destructive',
    },
    sync: {
      title: 'Wymusić synchronizację providera?',
      description: `Pobrane zostaną świeże dane modeli i cennika. Może to chwilę potrwać. Operacja jest odwracalna — wystarczy uruchomić sync ponownie.`,
      label: 'Synchronizuj',
      variant: 'default',
    },
    clear_data: {
      title: 'Wyczyścić dane modeli i cennika?',
      description: `Lokalna kopia modeli i cennika providera „${provider.name}" zostanie usunięta. Następna synchronizacja odbuduje dane. Może to chwilowo wpłynąć na przyszłe moduły AI korzystające z tego providera.`,
      label: 'Wyczyść dane',
      variant: 'destructive',
    },
  };

  return (
    <div>
      <PageHeader
        title={provider.name}
        description={
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">{PROVIDER_TYPE_LABELS[provider.provider_type]}</Badge>
            <ProviderStatusBadge status={provider.status} />
            <span className="text-muted-foreground">{provider.base_url}</span>
          </span> as unknown as string
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/admin/settings/ai/providers')}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Lista
            </Button>
            <Button variant="outline" onClick={() => navigate(`/admin/settings/ai/providers/${provider.id}/edit`)}>
              <Pencil className="mr-2 h-4 w-4" /> Edytuj
            </Button>
            <Button variant="outline" onClick={() => toast.success('Test połączenia (mock).')}>
              <Plug className="mr-2 h-4 w-4" /> Testuj
            </Button>
            <Button variant="outline" onClick={() => setConfirm('sync')}>
              <RefreshCw className="mr-2 h-4 w-4" /> Sync
            </Button>
            <Button variant="outline" onClick={() => setConfirm('rotate')}>
              <KeyRound className="mr-2 h-4 w-4" /> Rotuj klucz
            </Button>
            {provider.is_enabled && (
              <Button variant="outline" onClick={() => setConfirm('disable')}>
                <Power className="mr-2 h-4 w-4" /> Wyłącz
              </Button>
            )}
            <Button variant="outline" onClick={() => setConfirm('clear_data')}>
              <Eraser className="mr-2 h-4 w-4" /> Wyczyść dane
            </Button>
            <Button variant="destructive" onClick={() => setConfirm('delete')}>
              <Trash2 className="mr-2 h-4 w-4" /> Usuń
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="status" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="status">Status</TabsTrigger>
          <TabsTrigger value="config">Konfiguracja</TabsTrigger>
          <TabsTrigger value="limits">Limity i budżet</TabsTrigger>
          <TabsTrigger value="models">Modele</TabsTrigger>
          <TabsTrigger value="pricing">Cennik</TabsTrigger>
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
          <SettingsSection title="Modele providera" description="Konfiguracja modeli. Bez logiki używania w aplikacji.">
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
                      <TableHead>Modalności</TableHead>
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
                        <TableCell><Badge variant="outline">{MODEL_LIFECYCLE_LABELS[m.lifecycle_status]}</Badge></TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {m.modalities.map((mod) => (
                              <Badge key={mod} variant="secondary" className="text-[10px]">{mod}</Badge>
                            ))}
                          </div>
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

        <TabsContent value="pricing">
          <SettingsSection title="Cennik modeli">
            <p className="rounded-md border bg-muted/30 p-2 text-xs text-muted-foreground">
              Ceny mogą pochodzić z: API providera, parsera publicznego cennika, wpisu ręcznego administratora lub agregatora OpenAI-compatible.
            </p>
            {pricing.length === 0 ? (
              <EmptyState title="Brak cennika" description="Uruchom synchronizację cennika lub wprowadź ceny ręcznie." />
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Model</TableHead>
                      <TableHead>Jednostka</TableHead>
                      <TableHead className="text-right">Wejście</TableHead>
                      <TableHead className="text-right">Wyjście</TableHead>
                      <TableHead className="text-right">Cached</TableHead>
                      <TableHead className="text-right">Wejście (PLN)</TableHead>
                      <TableHead className="text-right">Wyjście (PLN)</TableHead>
                      <TableHead>FX</TableHead>
                      <TableHead>Źródło</TableHead>
                      <TableHead>Aktualizacja</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pricing.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs">{p.model_id}</TableCell>
                        <TableCell className="text-xs">{PRICING_UNIT_LABELS[p.unit_type]}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.price_input != null ? `${p.price_input} ${p.currency}` : '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.price_output != null ? `${p.price_output} ${p.currency}` : '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.price_cached_input != null ? `${p.price_cached_input} ${p.currency}` : '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.price_input_pln?.toFixed(3) ?? '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.price_output_pln?.toFixed(3) ?? '—'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {p.fx_rate ? `${p.fx_rate} (${p.fx_rate_date ? new Date(p.fx_rate_date).toLocaleDateString('pl-PL') : '—'})` : '—'}
                        </TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{PRICING_SOURCE_LABELS[p.source]}</Badge></TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatDate(p.updated_at)}</TableCell>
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
                      const cfg = SYNC_JOB_STATUS_LABELS[j.status];
                      return (
                        <TableRow key={j.id}>
                          <TableCell>{SYNC_JOB_TYPE_LABELS[j.job_type]}</TableCell>
                          <TableCell><Badge variant={cfg.tone}>{cfg.label}</Badge></TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(j.started_at)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDate(j.finished_at)}</TableCell>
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
          {/* TODO(Codex): rekordy zaczną pojawiać się po podpięciu triggera audit_table_change dla ai_providers. */}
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
