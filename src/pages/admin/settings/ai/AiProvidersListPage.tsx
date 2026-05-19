import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Eye, Pencil, Plug, RefreshCw, KeyRound, Power, Trash2, Bot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { DataTable } from '@/features/shared/table/DataTable';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { listProviders } from '@/features/ai-providers/mockApi';
import { PROVIDER_TYPE_LABELS } from '@/features/ai-providers/constants';
import { ProviderStatusBadge } from './components/ProviderStatusBadge';
import { BudgetUsageBar } from './components/BudgetUsageBar';
import type { AiProvider } from '@/features/ai-providers/types';
import { useState } from 'react';
import { toast } from 'sonner';

type CriticalAction = {
  provider: AiProvider;
  type: 'delete' | 'disable' | 'rotate' | 'sync';
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export default function AiProvidersListPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['ai-providers', 'list'],
    queryFn: listProviders,
  });

  const [confirm, setConfirm] = useState<CriticalAction | null>(null);

  const handleConfirm = () => {
    if (!confirm) return;
    // TODO(Codex): wywołaj realne API. Tutaj tylko UX feedback.
    const msgMap: Record<CriticalAction['type'], string> = {
      delete: `Provider „${confirm.provider.name}" zostanie usunięty (mock).`,
      disable: `Provider „${confirm.provider.name}" został wyłączony (mock).`,
      rotate: `Sekret providera „${confirm.provider.name}" został zrotowany (mock).`,
      sync: `Wymuszono synchronizację providera „${confirm.provider.name}" (mock).`,
    };
    toast.success(msgMap[confirm.type]);
    setConfirm(null);
  };

  if (isLoading) {
    return (
      <>
        <PageHeader title="Providers AI" description="Zarządzaj providerami modeli AI używanymi w systemie." />
        <LoadingState />
      </>
    );
  }

  if (isError) {
    return (
      <>
        <PageHeader title="Providers AI" />
        <ErrorState action={<Button onClick={() => refetch()}>Spróbuj ponownie</Button>} />
      </>
    );
  }

  const providers = data ?? [];

  return (
    <div>
      <PageHeader
        title="Providers AI"
        description="Konfiguracja providerów modeli AI. Tylko zarządzanie — moduły używające modeli powstaną w kolejnych etapach."
        actions={
          <Button onClick={() => navigate('/admin/settings/ai/providers/new')}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj providera
          </Button>
        }
      />

      {providers.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-8 w-8" />}
          title="Nie dodano jeszcze żadnego providera AI"
          description="Dodaj pierwszego providera, aby zarządzać modelami, cennikiem i limitami w jednym miejscu."
          action={
            <Button onClick={() => navigate('/admin/settings/ai/providers/new')}>
              <Plus className="mr-2 h-4 w-4" /> Dodaj providera
            </Button>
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
              accessor: (p) => PROVIDER_TYPE_LABELS[p.provider_type],
              cell: (p) => <Badge variant="outline">{PROVIDER_TYPE_LABELS[p.provider_type]}</Badge>,
            },
            {
              id: 'status',
              header: 'Status',
              cell: (p) => <ProviderStatusBadge status={p.status} />,
            },
            {
              id: 'endpoint',
              header: 'Endpoint',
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
              accessor: (p) => p.model_count,
              cell: (p) => <span className="tabular-nums">{p.model_count}</span>,
            },
            {
              id: 'currency',
              header: 'Waluta',
              cell: (p) => <span className="text-xs">{p.default_currency}</span>,
            },
            {
              id: 'budget',
              header: 'Wykorzystanie budżetu',
              cell: (p) => (
                <BudgetUsageBar
                  used={p.budget_used}
                  budget={p.budget_monthly}
                  threshold={p.budget_warning_threshold}
                  currency={p.default_currency}
                  compact
                />
              ),
            },
            {
              id: 'last_test',
              header: 'Ostatni test',
              cell: (p) => <span className="text-xs text-muted-foreground">{formatDate(p.connection.checked_at)}</span>,
            },
            {
              id: 'last_sync',
              header: 'Ostatnia sync',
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
                  <Button variant="ghost" size="icon" title="Szczegóły" onClick={() => navigate(`/admin/settings/ai/providers/${p.id}`)}>
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Edytuj" onClick={() => navigate(`/admin/settings/ai/providers/${p.id}/edit`)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Testuj połączenie"
                    onClick={() => toast.success(`Test połączenia dla „${p.name}" (mock).`)}
                  >
                    <Plug className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Synchronizuj teraz"
                    onClick={() => setConfirm({ provider: p, type: 'sync' })}
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Rotuj klucz API"
                    onClick={() => setConfirm({ provider: p, type: 'rotate' })}
                  >
                    <KeyRound className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title={p.is_enabled ? 'Wyłącz' : 'Włącz'}
                    onClick={() =>
                      p.is_enabled
                        ? setConfirm({ provider: p, type: 'disable' })
                        : toast.success(`Włączono „${p.name}" (mock).`)
                    }
                  >
                    <Power className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Usuń"
                    onClick={() => setConfirm({ provider: p, type: 'delete' })}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={
          confirm?.type === 'delete'
            ? 'Usunąć providera AI?'
            : confirm?.type === 'disable'
              ? 'Wyłączyć providera AI?'
              : confirm?.type === 'rotate'
                ? 'Zrotować klucz API providera?'
                : 'Wymusić synchronizację providera?'
        }
        description={
          confirm?.type === 'delete'
            ? `Provider „${confirm.provider.name}" wraz z konfiguracją, modelami i cennikiem zostanie trwale usunięty. Tej operacji nie można cofnąć. Przyszłe moduły AI utracą do niego dostęp.`
            : confirm?.type === 'disable'
              ? `Provider „${confirm?.provider.name}" przestanie być dostępny dla przyszłych modułów AI. Operacja jest odwracalna — możesz go ponownie włączyć.`
              : confirm?.type === 'rotate'
                ? `Nowy sekret zastąpi obecny dla providera „${confirm?.provider.name}". Stary klucz przestanie działać natychmiast. Operacja jest nieodwracalna — upewnij się, że masz nowy klucz pod ręką.`
                : `Wymuszone zostanie pobranie modeli, cennika i statusu limitów dla „${confirm?.provider.name}". Operacja może chwilę potrwać. Skutek systemowy: odświeżenie danych konfiguracyjnych providera.`
        }
        confirmLabel={
          confirm?.type === 'delete'
            ? 'Usuń providera'
            : confirm?.type === 'disable'
              ? 'Wyłącz'
              : confirm?.type === 'rotate'
                ? 'Zrotuj klucz'
                : 'Synchronizuj'
        }
        confirmVariant={confirm?.type === 'sync' ? 'default' : 'destructive'}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
