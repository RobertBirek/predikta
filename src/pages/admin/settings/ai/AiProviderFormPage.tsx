import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { notify } from '@/features/shared/helpers/messages';
import { isSafeOutboundHttpUrl } from '@/lib/urlValidation';
import { ArrowLeft, KeyRound, Plug, RefreshCw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ErrorState } from '@/features/shared/ui/states/ErrorState';
import { useHasPermission } from '@/hooks/useHasPermission';
import {
  getAiProvider,
  createAiProvider,
  updateAiProvider,
  rotateAiProviderSecret,
  testAiProviderConnection,
  syncAiProviderModels,
  adaptSafeToProvider,
} from '@/lib/aiProvidersApi';
import {
  BUDGET_OVERFLOW_LABELS,
  BUDGET_THRESHOLDS,
  CURRENCY_OPTIONS,
  PROVIDER_TYPE_HELP,
  PROVIDER_TYPE_LABELS,
  SYNC_SCHEDULE_LABELS,
} from '@/features/ai-providers/constants';
import type {
  AiProvider,
  AiProviderType,
  BudgetOverflowMode,
  SyncSchedule,
} from '@/features/ai-providers/types';

type FormState = {
  name: string;
  provider_type: AiProviderType;
  description: string;
  is_enabled: boolean;
  base_url: string;
  api_key_new: string;
  rotate_secret: boolean;
  organization_id: string;
  project_id: string;
  workspace_id: string;
  region: string;
  deployment_name: string;
  extra_headers: string;
  sync_models: boolean;
  sync_pricing: boolean;
  sync_limits: boolean;
  sync_schedule: SyncSchedule;
  default_currency: string;
  budget_monthly: string;
  budget_monthly_pln: string;
  budget_warning_threshold: 70 | 85 | 95;
  budget_overflow_mode: BudgetOverflowMode;
};

const EMPTY_FORM: FormState = {
  name: '',
  provider_type: 'openai_native',
  description: '',
  is_enabled: true,
  base_url: '',
  api_key_new: '',
  rotate_secret: true,
  organization_id: '',
  project_id: '',
  workspace_id: '',
  region: '',
  deployment_name: '',
  extra_headers: '',
  sync_models: true,
  sync_pricing: true,
  sync_limits: false,
  sync_schedule: 'manual',
  default_currency: 'USD',
  budget_monthly: '',
  budget_monthly_pln: '',
  budget_warning_threshold: 85,
  budget_overflow_mode: 'warn',
};

// Mapowanie pola z błędem walidacji na zakładkę, aby przeskoczyć do pierwszego błędu.
const FIELD_TAB: Record<string, string> = {
  name: 'basic',
  base_url: 'connection',
  region: 'connection',
  deployment_name: 'connection',
  extra_headers: 'connection',
  budget_monthly: 'budget',
};

function providerToForm(p: AiProvider): FormState {
  return {
    name: p.name,
    provider_type: p.provider_type,
    description: p.description,
    is_enabled: p.is_enabled,
    base_url: p.base_url,
    api_key_new: '',
    rotate_secret: false,
    organization_id: p.organization_id ?? '',
    project_id: p.project_id ?? '',
    workspace_id: p.workspace_id ?? '',
    region: p.region ?? '',
    deployment_name: p.deployment_name ?? '',
    extra_headers: p.extra_headers ? JSON.stringify(p.extra_headers, null, 2) : '',
    sync_models: p.sync_models,
    sync_pricing: p.sync_pricing,
    sync_limits: p.sync_limits,
    sync_schedule: p.sync_schedule,
    default_currency: p.default_currency,
    budget_monthly: String(p.budget_monthly ?? ''),
    budget_monthly_pln: String(p.budget_monthly_pln ?? ''),
    budget_warning_threshold: p.budget_warning_threshold,
    budget_overflow_mode: p.budget_overflow_mode,
  };
}

export default function AiProviderFormPage() {
  const { providerId } = useParams<{ providerId: string }>();
  const navigate = useNavigate();
  const isEdit = !!providerId;

  const [loading, setLoading] = useState(isEdit);
  const [original, setOriginal] = useState<AiProvider | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmBaseUrl, setConfirmBaseUrl] = useState<{ from: string; to: string } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingModels, setSyncingModels] = useState(false);
  const { allowed: canManageProvider, loading: managePermissionLoading } = useHasPermission('ai.providers.manage');
  const { allowed: canTest } = useHasPermission('ai.providers.test');
  const { allowed: canSync } = useHasPermission('ai.providers.sync');
  const baselineRef = useRef<FormState>(EMPTY_FORM);

  const isDirty = JSON.stringify(form) !== JSON.stringify(baselineRef.current);

  useEffect(() => {
    if (!isEdit || !providerId) return;
    let cancelled = false;
    (async () => {
      try {
        const { provider, models } = await getAiProvider(providerId);
        if (cancelled) return;
        const adapted = adaptSafeToProvider(provider, models.length);
        setOriginal(adapted);
        const initial = providerToForm(adapted);
        baselineRef.current = initial;
        setForm(initial);
      } catch {
        if (cancelled) return;
        notify.error('Nie znaleziono providera');
        navigate('/admin/settings/ai');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isEdit, providerId, navigate]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const isAzure = form.provider_type === 'azure_openai';

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Nazwa wewnętrzna jest wymagana';
    if (form.base_url.trim()) {
      if (!isSafeOutboundHttpUrl(form.base_url)) next.base_url = 'Base URL musi być publicznym adresem http(s), bez hostów lokalnych/prywatnych';
    }
    if (isAzure && !form.deployment_name.trim()) next.deployment_name = 'Dla Azure OpenAI wymagana jest nazwa deploymentu';
    if (isAzure && !form.region.trim()) next.region = 'Dla Azure OpenAI wymagany jest region';
    if (form.extra_headers.trim()) {
      try {
        const parsed = JSON.parse(form.extra_headers);
        if (typeof parsed !== 'object' || Array.isArray(parsed) || parsed === null) {
          next.extra_headers = 'Nagłówki muszą być obiektem JSON';
        }
      } catch {
        next.extra_headers = 'Nieprawidłowy JSON';
      }
    }
    if (form.budget_monthly && Number(form.budget_monthly) < 0) next.budget_monthly = 'Budżet nie może być ujemny';
    setErrors(next);
    return next;
  };

  const buildConfig = () => {
    const cfg: Record<string, unknown> = {
      sync_models: form.sync_models,
      sync_pricing: form.sync_pricing,
      sync_limits: form.sync_limits,
      sync_schedule: form.sync_schedule,
      budget_monthly: Number(form.budget_monthly) || 0,
      budget_monthly_pln: Number(form.budget_monthly_pln) || 0,
      budget_warning_threshold: form.budget_warning_threshold,
      budget_overflow_mode: form.budget_overflow_mode,
    };
    if (form.extra_headers.trim()) {
      try { cfg.extra_headers = JSON.parse(form.extra_headers); } catch { /* validated above */ }
    }
    return cfg;
  };

  const doSave = async () => {
    setPendingSave(true);
    try {
      const config = buildConfig();
      if (isEdit && providerId) {
        await updateAiProvider(providerId, {
          name: form.name,
          description: form.description,
          base_url: form.base_url || null,
          is_enabled: form.is_enabled,
          organization_id: form.organization_id || null,
          project_id: form.project_id || null,
          workspace_id: form.workspace_id || null,
          region: form.region || null,
          azure_deployment_name: form.deployment_name || null,
          default_currency: form.default_currency,
          config,
        });
        if (form.rotate_secret && form.api_key_new) {
          try {
            await rotateAiProviderSecret(providerId, form.api_key_new);
            notify.success('Zapisano zmiany providera.');
          } catch (rotateErr: unknown) {
            const rotateMsg = rotateErr instanceof Error ? rotateErr.message : 'nieznany błąd';
            notify.error('Dane providera zapisane, ale rotacja klucza API nie powiodła się', rotateMsg);
            navigate('/admin/settings/ai');
            return;
          }
        } else {
          notify.success('Zapisano zmiany providera.');
        }
      } else {
        await createAiProvider({
          name: form.name,
          description: form.description,
          provider_type: form.provider_type,
          base_url: form.base_url || null,
          api_key: form.api_key_new || undefined,
          is_enabled: form.is_enabled,
          organization_id: form.organization_id || null,
          project_id: form.project_id || null,
          workspace_id: form.workspace_id || null,
          region: form.region || null,
          azure_deployment_name: form.deployment_name || null,
          default_currency: form.default_currency,
          config,
        });
        notify.success('Utworzono providera.');
      }
      navigate('/admin/settings/ai');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Nieznany błąd';
      notify.error('Błąd zapisu', msg);
    } finally {
      setPendingSave(false);
    }
  };

  const handleSave = () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      const firstTab = FIELD_TAB[Object.keys(errs)[0]];
      if (firstTab) setActiveTab(firstTab);
      notify.error('Popraw zaznaczone pola formularza.');
      return;
    }
    if (isEdit && original && form.base_url !== original.base_url && form.base_url.trim()) {
      setConfirmBaseUrl({ from: original.base_url, to: form.base_url });
      return;
    }
    doSave();
  };

  const handleBack = () => {
    if (isDirty) { setConfirmDiscard(true); return; }
    navigate(-1);
  };

  const handleTest = () => {
    if (!isEdit || !providerId) { notify.info('Zapisz providera przed testem połączenia.'); return; }
    setTestingConn(true);
    testAiProviderConnection(providerId)
      .then((res) => {
        if (res.success) notify.success(`Połączenie działa. Opóźnienie: ${res.latency_ms ?? '—'} ms.`);
        else notify.error(`Test nieudany: ${res.error_message ?? res.status}.`);
      })
      .catch((e: Error) => notify.error('Błąd testu', e.message))
      .finally(() => setTestingConn(false));
  };

  const handleSync = () => {
    if (!isEdit || !providerId) { notify.info('Zapisz providera przed synchronizacją.'); return; }
    setSyncingModels(true);
    syncAiProviderModels(providerId)
      .then((res) => {
        const r = res as { models_added?: number; models_updated?: number };
        notify.success(`Synchronizacja ukończona. Nowe: ${r.models_added ?? 0}, zaktualizowane: ${r.models_updated ?? 0}.`);
      })
      .catch((e: Error) => notify.error('Błąd synchronizacji', e.message))
      .finally(() => setSyncingModels(false));
  };

  const helpText = PROVIDER_TYPE_HELP[form.provider_type];
  const currencyOptions = Array.from(new Set([...CURRENCY_OPTIONS, form.default_currency].filter(Boolean)));
  const errorCountByTab = Object.keys(errors).reduce<Record<string, number>>((acc, key) => {
    const tab = FIELD_TAB[key];
    if (tab) acc[tab] = (acc[tab] ?? 0) + 1;
    return acc;
  }, {});

  if (loading || managePermissionLoading) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <LoadingState />
      </>
    );
  }

  if (!canManageProvider) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <ErrorState title="Brak uprawnienia" description="Nie masz uprawnienia do zarządzania providerami AI." />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? `Edycja: ${original?.name ?? ''}` : 'Nowy provider AI'}
        description="Konfiguracja providera AI używanego w systemie. Sekret jest zapisywany w bezpiecznym magazynie i nie będzie widoczny po zapisie."
        showBreadcrumbs={false}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleBack}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Wróć
            </Button>
            <Button onClick={handleSave} disabled={pendingSave}>
              <Save className="mr-2 h-4 w-4" /> {pendingSave ? 'Zapisywanie…' : 'Zapisz'}
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="basic">Dane podstawowe<TabErrorBadge count={errorCountByTab.basic} /></TabsTrigger>
          <TabsTrigger value="connection">Połączenie<TabErrorBadge count={errorCountByTab.connection} /></TabsTrigger>
          <TabsTrigger value="sync">Synchronizacja</TabsTrigger>
          <TabsTrigger value="budget">Budżet<TabErrorBadge count={errorCountByTab.budget} /></TabsTrigger>
        </TabsList>

        <TabsContent value="basic">
        <SettingsSection title="Dane podstawowe" description="Identyfikacja providera w systemie.">
          <SettingsField id="prv-name" label="Nazwa wewnętrzna" hint="Wyświetlana w panelu administracyjnym." error={errors.name}>
            <Input id="prv-name" value={form.name} onChange={(e) => set('name', e.target.value)} />
          </SettingsField>
          <SettingsField id="prv-type" label="Typ providera">
            <Select
              value={form.provider_type}
              onValueChange={(v) => set('provider_type', v as AiProviderType)}
              disabled={isEdit}
            >
              <SelectTrigger id="prv-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PROVIDER_TYPE_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isEdit && <p className="text-xs text-muted-foreground">Typ providera nie może być zmieniony po utworzeniu.</p>}
          </SettingsField>
          {helpText && (
            <p className="rounded-md border border-amber-300/40 bg-amber-50/40 p-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {helpText}
            </p>
          )}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="prv-active" className="text-sm font-medium">Aktywny</Label>
              <p className="text-xs text-muted-foreground">Wyłączony provider nie będzie dostępny dla przyszłych modułów AI.</p>
            </div>
            <Switch id="prv-active" checked={form.is_enabled} onCheckedChange={(v) => set('is_enabled', v)} />
          </div>
          <SettingsField id="prv-desc" label="Opis (opcjonalnie)">
            <Textarea id="prv-desc" rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </SettingsField>
        </SettingsSection>
        </TabsContent>

        <TabsContent value="connection">
        <SettingsSection title="Połączenie" description="Adres endpointu i poświadczenia.">
          <SettingsField
            id="prv-url"
            label="Base URL"
            hint="Adres bazowy bez końcówki /v1 — wersja API jest doklejana automatycznie. Puste = domyślny endpoint dostawcy."
            error={errors.base_url}
          >
            <Input id="prv-url" value={form.base_url} onChange={(e) => set('base_url', e.target.value)} placeholder="https://api.openai.com" />
          </SettingsField>

          <div className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">API key / token</Label>
                {original?.masked_secret && (
                  <p className="text-xs text-muted-foreground">Obecny sekret: <code>{original.masked_secret}</code></p>
                )}
              </div>
              {isEdit && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="rotate" className="text-xs">Ustaw nowy sekret</Label>
                  <Switch id="rotate" checked={form.rotate_secret} onCheckedChange={(v) => set('rotate_secret', v)} />
                </div>
              )}
            </div>
            {(form.rotate_secret || !isEdit) && (
              <Input
                type="password"
                value={form.api_key_new}
                onChange={(e) => set('api_key_new', e.target.value)}
                placeholder="Wklej klucz API"
              />
            )}
            <p className="text-xs text-muted-foreground">
              <KeyRound className="mr-1 inline h-3 w-3" />
              Sekret jest zapisywany w bezpiecznym magazynie. Po zapisie wyświetlana będzie wyłącznie maska.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SettingsField id="prv-org" label="Organization ID (opcjonalnie)">
              <Input id="prv-org" value={form.organization_id} onChange={(e) => set('organization_id', e.target.value)} />
            </SettingsField>
            <SettingsField id="prv-proj" label="Project ID (opcjonalnie)">
              <Input id="prv-proj" value={form.project_id} onChange={(e) => set('project_id', e.target.value)} />
            </SettingsField>
            <SettingsField id="prv-ws" label="Workspace ID (opcjonalnie)">
              <Input id="prv-ws" value={form.workspace_id} onChange={(e) => set('workspace_id', e.target.value)} />
            </SettingsField>
            <SettingsField
              id="prv-region"
              label={isAzure ? 'Region' : 'Region (opcjonalnie)'}
              hint={isAzure ? 'Wymagany dla Azure OpenAI.' : undefined}
              error={errors.region}
            >
              <Input id="prv-region" value={form.region} onChange={(e) => set('region', e.target.value)} />
            </SettingsField>
            {isAzure && (
              <SettingsField id="prv-dep" label="Deployment name" hint="Wymagane dla Azure OpenAI." error={errors.deployment_name}>
                <Input id="prv-dep" value={form.deployment_name} onChange={(e) => set('deployment_name', e.target.value)} />
              </SettingsField>
            )}
          </div>

          <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen} className="rounded-md border">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="w-full justify-between">
                Zaawansowane: dodatkowe nagłówki
                <span className="text-xs text-muted-foreground">{advancedOpen ? 'ukryj' : 'pokaż'}</span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t p-3">
              <SettingsField
                id="prv-headers"
                label="Nagłówki (JSON)"
                hint='Przykład: {"X-Custom":"value"}'
                error={errors.extra_headers}
              >
                <Textarea
                  id="prv-headers"
                  rows={4}
                  value={form.extra_headers}
                  onChange={(e) => set('extra_headers', e.target.value)}
                  className="font-mono text-xs"
                />
              </SettingsField>
            </CollapsibleContent>
          </Collapsible>
        </SettingsSection>
        </TabsContent>

        <TabsContent value="sync">
        <SettingsSection title="Synchronizacja" description="Automatyzacja pobierania modeli i cennika.">
          <ToggleRow
            label="Automatycznie synchronizuj modele"
            value={form.sync_models}
            onChange={(v) => set('sync_models', v)}
          />
          <ToggleRow
            label="Automatycznie synchronizuj cennik"
            value={form.sync_pricing}
            onChange={(v) => set('sync_pricing', v)}
          />
          <ToggleRow
            label="Automatycznie synchronizuj status limitów / budżetu"
            hint="Tylko dla providerów wspierających odczyt budżetu (np. Anthropic, OpenAI billing)."
            value={form.sync_limits}
            onChange={(v) => set('sync_limits', v)}
          />
          <SettingsField id="prv-schedule" label="Harmonogram synchronizacji">
            <Select value={form.sync_schedule} onValueChange={(v) => set('sync_schedule', v as SyncSchedule)}>
              <SelectTrigger id="prv-schedule"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(SYNC_SCHEDULE_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>
          <div className="flex flex-wrap gap-2">
            {canTest && (
              <Button variant="outline" type="button" onClick={handleTest} disabled={testingConn || !isEdit}>
                <Plug className="mr-2 h-4 w-4" /> {testingConn ? 'Testowanie…' : 'Testuj połączenie'}
              </Button>
            )}
            {canSync && (
              <Button variant="outline" type="button" onClick={handleSync} disabled={syncingModels || !isEdit}>
                <RefreshCw className="mr-2 h-4 w-4" /> {syncingModels ? 'Synchronizacja…' : 'Synchronizuj teraz'}
              </Button>
            )}
          </div>
          {!isEdit && (
            <p className="text-xs text-muted-foreground">Test i synchronizacja są dostępne po zapisaniu providera.</p>
          )}
        </SettingsSection>
        </TabsContent>

        <TabsContent value="budget">
        <SettingsSection title="Budżet" description="Limity miesięczne i zachowanie po przekroczeniu.">
          <div className="grid gap-3 sm:grid-cols-3">
            <SettingsField id="prv-currency" label="Waluta bazowa">
              <Select value={form.default_currency} onValueChange={(v) => set('default_currency', v)}>
                <SelectTrigger id="prv-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {currencyOptions.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SettingsField>
            <SettingsField id="prv-budget" label="Budżet miesięczny" error={errors.budget_monthly}>
              <Input id="prv-budget" type="number" min={0} step="0.01" value={form.budget_monthly} onChange={(e) => set('budget_monthly', e.target.value)} />
            </SettingsField>
            <SettingsField id="prv-budget-pln" label="Budżet miesięczny w PLN" hint="Opcjonalny limit w PLN — wpisywany ręcznie.">
              <Input id="prv-budget-pln" type="number" min={0} step="0.01" value={form.budget_monthly_pln} onChange={(e) => set('budget_monthly_pln', e.target.value)} />
            </SettingsField>
          </div>

          <div>
            <Label className="mb-2 block text-sm font-medium">Próg ostrzeżenia</Label>
            <RadioGroup
              value={String(form.budget_warning_threshold)}
              onValueChange={(v) => set('budget_warning_threshold', Number(v) as 70 | 85 | 95)}
              className="flex gap-4"
            >
              {BUDGET_THRESHOLDS.map((t) => (
                <label key={t} className="flex cursor-pointer items-center gap-2 text-sm">
                  <RadioGroupItem value={String(t)} id={`thr-${t}`} />
                  {t}%
                </label>
              ))}
            </RadioGroup>
          </div>

          <div>
            <Label className="mb-2 block text-sm font-medium">Tryb po przekroczeniu</Label>
            <RadioGroup
              value={form.budget_overflow_mode}
              onValueChange={(v) => set('budget_overflow_mode', v as BudgetOverflowMode)}
              className="space-y-2"
            >
              {(Object.entries(BUDGET_OVERFLOW_LABELS) as [BudgetOverflowMode, string][]).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm">
                  <RadioGroupItem value={key} id={`ovf-${key}`} className="mt-0.5" />
                  <span>{label}</span>
                </label>
              ))}
            </RadioGroup>
            <p className="mt-2 text-xs text-muted-foreground">
              Blokada zostanie wykorzystana przez przyszłe moduły AI. Na tym etapie wpływa tylko na konfigurację providera.
            </p>
          </div>
        </SettingsSection>
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-0 z-10 mt-6 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <Button variant="outline" onClick={handleBack}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Wróć
        </Button>
        <Button onClick={handleSave} disabled={pendingSave}>
          <Save className="mr-2 h-4 w-4" /> {pendingSave ? 'Zapisywanie…' : 'Zapisz'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={(open) => { if (!open) setConfirmDiscard(false); }}
        title="Porzucić niezapisane zmiany?"
        description="W formularzu są niezapisane zmiany. Jeśli wyjdziesz, zostaną utracone."
        confirmLabel="Porzuć zmiany"
        confirmVariant="destructive"
        onConfirm={() => { setConfirmDiscard(false); navigate(-1); }}
      />

      <ConfirmDialog
        open={!!confirmBaseUrl}
        onOpenChange={(open) => { if (!open) setConfirmBaseUrl(null); }}
        title="Zmienić Base URL providera?"
        description={`Zmieniasz endpoint z „${confirmBaseUrl?.from}" na „${confirmBaseUrl?.to}". Wszystkie zapytania będą trafiać pod nowy adres. Zalecane jest ponowne wykonanie synchronizacji.`}
        confirmLabel="Zmień Base URL"
        confirmVariant="destructive"
        onConfirm={() => {
          setConfirmBaseUrl(null);
          doSave();
        }}
      />
    </div>
  );
}

function TabErrorBadge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <Badge
      variant="destructive"
      className="ml-1.5 h-4 min-w-4 justify-center rounded-full px-1 text-[10px] leading-none"
      aria-label={`Liczba błędów: ${count}`}
    >
      {count}
    </Badge>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border p-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch checked={value} onCheckedChange={onChange} />
    </div>
  );
}
