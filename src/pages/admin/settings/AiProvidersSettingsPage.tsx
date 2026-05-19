import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Trash2, Pencil, Loader2, Brain, Zap, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { PermissionGate } from '@/features/shared/auth/PermissionGate';
import { auditSafe } from '@/features/shared/helpers/audit';
import {
  PROVIDER_TYPES,
  type AiProviderSafe,
  type CreateProviderInput,
  createProviderSchema,
  listAiProvidersQuery,
  createAiProvider,
  updateAiProvider,
  deleteAiProvider,
  testAiProviderConnection,
  syncAiProviderModels,
  rotateAiProviderSecret,
} from '@/lib/aiProvidersApi';

const PROVIDER_TYPE_LABELS: Record<string, string> = {
  openai_native: 'OpenAI',
  openai_compatible: 'OpenAI-compatible',
  anthropic_native: 'Anthropic',
  google_native: 'Google AI',
  azure_openai: 'Azure OpenAI',
  local_runtime: 'Local Runtime',
  custom: 'Custom (ręczny)',
};

const EMPTY_FORM: CreateProviderInput & { api_key: string } = {
  name: '',
  description: '',
  provider_type: 'openai_native',
  base_url: null,
  api_key: '',
  organization_id: null,
  project_id: null,
  default_currency: 'USD',
  is_enabled: false,
};

export default function AiProvidersSettingsPage() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const { data: providers = [], isLoading, isError, refetch } = useQuery<AiProviderSafe[]>({
    queryKey: ['ai_providers'],
    queryFn: listAiProvidersQuery,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const validated = createProviderSchema.safeParse(form);
      if (!validated.success) {
        const first = validated.error.issues[0];
        throw new Error(first?.message ?? 'Błąd walidacji');
      }
      if (editId) {
        const { api_key, provider_type: _type, ...updates } = validated.data;
        await updateAiProvider(editId, updates);
        if (api_key) {
          await rotateAiProviderSecret(editId, api_key);
        }
        await auditSafe('ai_provider.updated', { entityType: 'ai_provider', entityId: editId, details: { name: form.name } });
      } else {
        const { id } = await createAiProvider(validated.data);
        await auditSafe('ai_provider.created', { entityType: 'ai_provider', entityId: id, details: { name: form.name, provider_type: form.provider_type } });
      }
    },
    onSuccess: () => {
      toast.success(editId ? 'Provider zaktualizowany' : 'Provider dodany');
      setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ['ai_providers'] });
    },
    onError: (err: Error) => toast.error('Błąd zapisu', { description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const name = providers.find(p => p.id === id)?.name ?? '';
      await deleteAiProvider(id);
      await auditSafe('ai_provider.deleted', { entityType: 'ai_provider', entityId: id, details: { name } });
    },
    onSuccess: () => {
      toast.success('Provider usunięty');
      queryClient.invalidateQueries({ queryKey: ['ai_providers'] });
    },
    onError: (err: Error) => toast.error('Błąd usuwania', { description: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, is_enabled }: { id: string; is_enabled: boolean }) => {
      await updateAiProvider(id, { is_enabled });
      await auditSafe(is_enabled ? 'ai_provider.enabled' : 'ai_provider.disabled', { entityType: 'ai_provider', entityId: id });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ai_providers'] }),
    onError: (err: Error) => toast.error('Błąd zmiany statusu', { description: err.message }),
  });

  const openCreate = () => {
    setEditId(null);
    setForm({ ...EMPTY_FORM });
    setDialogOpen(true);
  };

  const openEdit = (p: AiProviderSafe) => {
    setEditId(p.id);
    setForm({
      name: p.name,
      description: p.description,
      provider_type: p.provider_type,
      base_url: p.base_url,
      api_key: '',
      organization_id: p.organization_id,
      project_id: p.project_id,
      default_currency: p.default_currency,
      is_enabled: p.is_enabled,
    });
    setDialogOpen(true);
  };

  const handleTest = async (p: AiProviderSafe) => {
    setTestingId(p.id);
    try {
      const result = await testAiProviderConnection(p.id);
      if (result.success) {
        toast.success(`Połączenie OK (${result.latency_ms ?? '?'} ms)`);
      } else {
        toast.error('Połączenie nieudane', { description: result.error_message ?? result.error_code ?? 'Nieznany błąd' });
      }
      queryClient.invalidateQueries({ queryKey: ['ai_providers'] });
    } catch (e: unknown) {
      toast.error('Błąd testu', { description: e instanceof Error ? e.message : 'Nieznany błąd' });
    } finally {
      setTestingId(null);
    }
  };

  const handleSync = async (p: AiProviderSafe) => {
    setSyncingId(p.id);
    try {
      const result = await syncAiProviderModels(p.id);
      toast.success(`Modele zsynchronizowane (+${result.models_added ?? 0} nowych)`);
      queryClient.invalidateQueries({ queryKey: ['ai_providers'] });
    } catch (e: unknown) {
      toast.error('Błąd synchronizacji', { description: e instanceof Error ? e.message : 'Nieznany błąd' });
    } finally {
      setSyncingId(null);
    }
  };

  const deleteProviderName = providers.find(p => p.id === confirmDeleteId)?.name;

  if (isLoading) return <LoadingState title="Ładowanie providerów AI" />;
  if (isError) return <ErrorState title="Błąd ładowania providerów AI" onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" /> AI Providers
            </CardTitle>
            <CardDescription>Konfiguracja providerów modeli AI używanych przez aplikację.</CardDescription>
          </div>
          <PermissionGate requireAdmin>
            <Button onClick={openCreate} size="sm">
              <Plus className="mr-2 h-4 w-4" /> Dodaj provider
            </Button>
          </PermissionGate>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <EmptyState
              title="Brak providerów AI"
              description="Dodaj pierwszego providera, aby skonfigurować dostęp do modeli AI."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nazwa</TableHead>
                  <TableHead>Typ</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>API Key</TableHead>
                  <TableHead>Aktywny</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {PROVIDER_TYPE_LABELS[p.provider_type] ?? p.provider_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge variant="generic" status={p.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {p.has_secret ? (
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3 text-green-500" /> ●●●●●●●●
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <XCircle className="h-3 w-3 text-muted-foreground" /> Brak
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <PermissionGate requireAdmin fallback={
                        <Switch checked={p.is_enabled} disabled />
                      }>
                        <Switch
                          checked={p.is_enabled}
                          onCheckedChange={(v) => toggleMutation.mutate({ id: p.id, is_enabled: v })}
                        />
                      </PermissionGate>
                    </TableCell>
                    <TableCell className="text-right">
                      <PermissionGate requireAdmin>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost" size="icon"
                            onClick={() => handleTest(p)}
                            disabled={testingId === p.id}
                            title="Testuj połączenie"
                          >
                            {testingId === p.id
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <Zap className="h-4 w-4" />}
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            onClick={() => handleSync(p)}
                            disabled={syncingId === p.id || p.provider_type === 'custom'}
                            title="Synchronizuj modele"
                          >
                            {syncingId === p.id
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <RefreshCw className="h-4 w-4" />}
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(p)} title="Edytuj">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            onClick={() => setConfirmDeleteId(p.id)}
                            title="Usuń"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </PermissionGate>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edytuj provider' : 'Nowy provider AI'}</DialogTitle>
            <DialogDescription>
              {editId
                ? 'Zaktualizuj konfigurację providera. Zostaw pole API Key puste, aby zachować aktualny klucz.'
                : 'Skonfiguruj połączenie z providerem modeli AI.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Nazwa *</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="np. OpenAI Produkcja" />
            </div>
            <div className="space-y-2">
              <Label>Opis</Label>
              <Input value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Opcjonalny opis konfiguracji" />
            </div>
            {!editId && (
              <div className="space-y-2">
                <Label>Typ providera *</Label>
                <Select
                  value={form.provider_type}
                  onValueChange={v => setForm(f => ({ ...f, provider_type: v as typeof form.provider_type }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDER_TYPES.map(t => (
                      <SelectItem key={t} value={t}>{PROVIDER_TYPE_LABELS[t] ?? t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {(form.provider_type === 'openai_compatible' || form.provider_type === 'local_runtime' || form.provider_type === 'azure_openai') && (
              <div className="space-y-2">
                <Label>Base URL</Label>
                <Input
                  value={form.base_url ?? ''}
                  onChange={e => setForm(f => ({ ...f, base_url: e.target.value || null }))}
                  placeholder="https://api.example.com"
                />
              </div>
            )}
            <div className="space-y-2">
              <Label>API Key {editId ? '(zostaw puste aby nie zmieniać)' : ''}</Label>
              <Input
                type="password"
                value={form.api_key ?? ''}
                onChange={e => setForm(f => ({ ...f, api_key: e.target.value }))}
                placeholder={editId ? '●●●●●●●●●●●●' : 'sk-...'}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2">
              <Label>Waluta domyślna</Label>
              <Input
                value={form.default_currency}
                onChange={e => setForm(f => ({ ...f, default_currency: e.target.value.toUpperCase().slice(0, 3) }))}
                placeholder="USD"
                maxLength={3}
                className="w-24"
              />
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={form.is_enabled}
                onCheckedChange={v => setForm(f => ({ ...f, is_enabled: v }))}
                id="provider-enabled"
              />
              <Label htmlFor="provider-enabled">Aktywny</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Anuluj</Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editId ? 'Zapisz' : 'Utwórz'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm delete */}
      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}
        title="Usunąć provider?"
        description={`Provider "${deleteProviderName}" zostanie trwale usunięty wraz z modelami i pricingiem. API key zostanie usunięty z Vault. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń provider"
        onConfirm={async () => {
          if (confirmDeleteId) await deleteMutation.mutateAsync(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
