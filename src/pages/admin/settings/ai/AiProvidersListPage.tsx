import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Eye, Pencil, Plug, RefreshCw, Power, Trash2, Bot, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { DataTable } from '@/features/shared/table/DataTable';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { useHasPermission } from '@/hooks/useHasPermission';
import {
  listAiProviders,
  deleteAiProvider,
  updateAiProvider,
  testAiProviderConnection,
  syncAiProviderModels,
  adaptSafeToProvider,
} from '@/lib/aiProvidersApi';
import { PROVIDER_TYPE_LABELS, PROVIDER_STATUS_LABELS } from '@/features/ai-providers/constants';
import { ProviderStatusBadge } from './components/ProviderStatusBadge';
import { BudgetUsageBar } from './components/BudgetUsageBar';
import type { AiProvider } from '@/features/ai-providers/types';
import { useState } from 'react';
import { notify } from '@/features/shared/helpers/messages';

type CriticalAction = {
  provider: AiProvider;
  type: 'delete' | 'disable' | 'sync';
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export default function AiProvidersListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { allowed: canManage } = useHasPermission('ai.providers.manage');
  const { allowed: canTest } = useHasPermission('ai.providers.test');
  const { allowed: canSync } = useHasPermission('ai.providers.sync');
  const { allowed: canDelete } = useHasPermission('ai.providers.delete');

  const { data: listData, isLoading, isError, refetch } = useQuery({
    queryKey: ['ai-providers', 'list'],
    queryFn: () => listAiProviders(),
  });

  const providers = (listData?.data ?? []).map(p => adaptSafeToProvider(p));

  const [confirm, setConfirm] = useState<CriticalAction | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAiProvider(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      notify.success('Provider został usunięty.');
      setConfirm(null);
    },
    onError: (e: Error) => notify.error(`Błąd usuwania: ${e.message}`),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      updateAiProvider(id, { is_enabled: enabled }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      notify.success(vars.enabled ? 'Provider został włączony.' : 'Provider został wyłączony.');
      setConfirm(null);
    },
    onError: (e: Error) => notify.error(`Błąd: ${e.message}`),
  });

  const handleConfirm = () => {
    if (!confirm) return;
    if (confirm.type === 'delete') {
      deleteMutation.mutate(confirm.provider.id);
    } else if (confirm.type === 'disable') {
      toggleMutation.mutate({ id: confirm.provider.id, enabled: false });
    } else if (confirm.type === 'sync') {
      setSyncingId(confirm.provider.id);
      setConfirm(null);
      syncAiProviderModels(confirm.provider.id)
        .then((res) => {
          queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
          const r = res as { models_added?: number; models_updated?: number; total?: number };
          notify.success(`Synchronizacja ukończona. Nowe: ${r.models_added ?? 0}, zaktualizowane: ${r.models_updated ?? 0}.`);
        })
        .catch((e: Error) => notify.error(`Błąd synchronizacji: ${e.message}`))
        .finally(() => setSyncingId(null));
    }
  };

  const handleTest = (p: AiProvider) => {
    setTestingId(p.id);
    testAiProviderConnection(p.id)
      .then((res) => {
        if (res.success) {
          notify.success(`Połączenie z „${p.name}" działa. Opóźnienie: ${res.latency_ms ?? '—'} ms.`);
        } else {
          notify.error(`Test nieudany dla „${p.name}": ${res.error_message ?? res.status}.`);
        }
        queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      })
      .catch((e: Error) => notify.error(`Błąd testu: ${e.message}`))
      .finally(() => setTestingId(null));
  };

  if (isLoading) {
    return (
      <>
        <PageHeader title="Dostawcy AI" description="Zarządzaj providerami modeli AI używanymi w systemie." showBreadcrumbs={false} />
        <LoadingState />
      </>
    );
  }

  if (isError) {
    return (
      <>
        <PageHeader title="Dostawcy AI" showBreadcrumbs={false} />
        <ErrorState action={<Button onClick={() => refetch()}>Spróbuj ponownie</Button>} />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title="Dostawcy AI"
        description="Konfiguracja providerów modeli AI. Tylko zarządzanie — moduły używające modeli powstaną w kolejnych etapach."
        showBreadcrumbs={false}
        actions={
          canManage && (
            <Button onClick={() => navigate('/admin/settings/ai/providers/new')}>
              <Plus className="mr-2 h-4 w-4" /> Dodaj providera
            </Button>
          )
        }
      />

      {providers.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-8 w-8" />}
          title="Nie dodano jeszcze żadnego providera AI"
          description="Dodaj pierwszego providera, aby zarządzać modelami, cennikiem i limitami w jednym miejscu."
          action={
            canManage && (
              <Button onClick={() => navigate('/admin/settings/ai/providers/new')}>
                <Plus className="mr-2 h-4 w-4" /> Dodaj providera
              </Button>
            )
          }
        />
      ) : (
        <DataTable<AiProvider>
          rows={providers}
          searchableText={(p) => `${p.name} ${p.provider_type} ${p.base_url}`}
          searchPlaceholder="Szukaj po nazwie, typie lub endpoincie..."
          columns={[
            {
              id: 'name',
              header: 'Nazwa',
              sortable: true,
              accessor: (p) => p.name,
              cell: (p) => (
                <Link to={`/admin/settings/ai/providers/${p.id}`} className="font-medium hover:underline">
                  {p.name}
                </Link>
              ),
            },
            {
              id: 'type',
              header: 'Typ',
              sortable: true,
              className: 'hidden md:table-cell',
              accessor: (p) => PROVIDER_TYPE_LABELS[p.provider_type],
              cell: (p) => <Badge variant="outline">{PROVIDER_TYPE_LABELS[p.provider_type]}</Badge>,
            },
            {
              id: 'status',
              header: 'Status',
              sortable: true,
              accessor: (p) => PROVIDER_STATUS_LABELS[p.status].label,
              cell: (p) => <ProviderStatusBadge status={p.status} />,
            },
            {
              id: 'endpoint',
              header: 'Endpoint',
              className: 'hidden 2xl:table-cell',
              cell: (p) => (
                <span className="block max-w-[220px] truncate text-xs text-muted-foreground" title={p.base_url}>
                  {p.base_url || '—'}
                </span>
              ),
            },
            {
              id: 'models',
              header: 'Modele',
              sortable: true,
              className: 'hidden lg:table-cell',
              accessor: (p) => p.model_count,
              cell: (p) => <span className="tabular-nums">{p.model_count}</span>,
            },
            {
              id: 'budget',
              header: 'Wykorzystanie budżetu',
              cell: (p) => (
                <BudgetUsageBar
                  used={p.budget_monthly_pln > 0 ? p.budget_used_pln : p.budget_used}
                  budget={p.budget_monthly_pln > 0 ? p.budget_monthly_pln : p.budget_monthly}
                  threshold={p.budget_warning_threshold}
                  currency={p.budget_monthly_pln > 0 ? 'PLN' : p.default_currency}
                  compact
                />
              ),
            },
            {
              id: 'last_test',
              header: 'Ostatni test',
              sortable: true,
              className: 'hidden xl:table-cell',
              accessor: (p) => p.connection.checked_at,
              cell: (p) => <span className="text-xs text-muted-foreground">{formatDate(p.connection.checked_at)}</span>,
            },
            {
              id: 'last_sync',
              header: 'Ostatnia synchronizacja',
              className: 'hidden xl:table-cell',
              cell: (p) => (
                <span className="text-xs text-muted-foreground">
                  {formatDate(p.last_models_sync_at || p.last_pricing_sync_at)}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Akcje',
              className: 'text-right',
              cell: (p) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" title="Szczegóły" aria-label="Szczegóły" onClick={() => navigate(`/admin/settings/ai/providers/${p.id}`)}>
                    <Eye className="h-4 w-4" />
                  </Button>
                  {(canManage || canTest || canSync || canDelete) && (
                    <>
                      {canManage && (
                        <Button variant="ghost" size="icon" title="Edytuj" aria-label="Edytuj" onClick={() => navigate(`/admin/settings/ai/providers/${p.id}/edit`)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" title="Więcej akcji" aria-label="Więcej akcji">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canTest && (
                            <DropdownMenuItem disabled={testingId === p.id} onClick={() => handleTest(p)}>
                              <Plug className="mr-2 h-4 w-4" /> Testuj połączenie
                            </DropdownMenuItem>
                          )}
                          {canSync && (
                            <DropdownMenuItem disabled={syncingId === p.id} onClick={() => setConfirm({ provider: p, type: 'sync' })}>
                              <RefreshCw className="mr-2 h-4 w-4" /> Synchronizuj modele
                            </DropdownMenuItem>
                          )}
                          {canManage && (
                            <DropdownMenuItem
                              onClick={() =>
                                p.is_enabled
                                  ? setConfirm({ provider: p, type: 'disable' })
                                  : toggleMutation.mutate({ id: p.id, enabled: true })
                              }
                            >
                              <Power className="mr-2 h-4 w-4" /> {p.is_enabled ? 'Wyłącz' : 'Włącz'}
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive" onClick={() => setConfirm({ provider: p, type: 'delete' })}>
                                <Trash2 className="mr-2 h-4 w-4" /> Usuń
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title={
          confirm?.type === 'delete'
            ? 'Usunąć providera AI?'
            : confirm?.type === 'disable'
              ? 'Wyłączyć providera AI?'
              : 'Wymusić synchronizację modeli?'
        }
        description={
          confirm?.type === 'delete'
            ? `Provider „${confirm.provider.name}" wraz z konfiguracją, modelami i cennikiem zostanie trwale usunięty. Tej operacji nie można cofnąć.`
            : confirm?.type === 'disable'
              ? `Provider „${confirm?.provider.name}" przestanie być dostępny dla przyszłych modułów AI. Operacja jest odwracalna.`
              : `Pobrane zostaną aktualne modele dla „${confirm?.provider.name}". Modele nieobecne w odpowiedzi API zostaną oznaczone jako niedostępne.`
        }
        confirmLabel={
          confirm?.type === 'delete' ? 'Usuń providera'
            : confirm?.type === 'disable' ? 'Wyłącz'
              : 'Synchronizuj'
        }
        confirmVariant={confirm?.type === 'sync' ? 'default' : 'destructive'}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
