import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { notify } from '@/features/shared/helpers/messages';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useHasPermission } from '@/hooks/useHasPermission';
import {
  MODEL_MODALITIES,
  PRICING_UNIT_TYPES,
  updateProviderModel,
  upsertProviderModelPricing,
  type AiProviderModel,
  type AiProviderPricing,
} from '@/lib/aiProvidersApi';
import {
  MODEL_LIFECYCLE_LABELS,
  PRICING_UNIT_LABELS,
} from '@/features/ai-providers/constants';
import type { ModelLifecycleStatus, ModelModality, PricingUnitType } from '@/features/ai-providers/types';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: AiProviderModel | null;
  pricing: AiProviderPricing[];
  pricingComplete: boolean;
  onSaved: () => void;
};

type ModelForm = {
  display_name: string;
  lifecycle_status: ModelLifecycleStatus;
  modalities: ModelModality[];
  input_modalities: ModelModality[];
  output_modalities: ModelModality[];
  context_window: string;
  max_output_tokens: string;
  speed_tier: string;
  knowledge_cutoff: string;
  reasoning_supported: boolean;
  reasoning_token_support: boolean;
  cache_supported: boolean;
  supports_tools: boolean;
  supports_json: boolean;
  supports_vision: boolean;
  is_default: boolean;
  capabilitiesJson: string;
  prices: Record<PricingUnitType, string>;
  currency: string;
};

const PRIMARY_PRICE_UNITS: PricingUnitType[] = ['input_token', 'output_token', 'cached_input_token'];

const emptyPrices = () =>
  Object.fromEntries(PRICING_UNIT_TYPES.map((unit) => [unit, ''])) as Record<PricingUnitType, string>;

function toNumberOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0 || !Number.isInteger(num)) {
    throw new Error('Context window i max output tokens muszą być dodatnimi liczbami całkowitymi.');
  }
  return num;
}

function toPriceRows(form: ModelForm) {
  return PRICING_UNIT_TYPES
    .map((unit_type) => ({ unit_type, value: form.prices[unit_type]?.trim() ?? '' }))
    .filter((row) => row.value !== '')
    .map((row) => {
      const price = Number(row.value);
      if (!Number.isFinite(price) || price < 0) {
        throw new Error('Ceny muszą być liczbami większymi lub równymi 0.');
      }
      return { unit_type: row.unit_type, price, currency: form.currency.toUpperCase() };
    });
}

function buildInitialForm(model: AiProviderModel, pricing: AiProviderPricing[]): ModelForm {
  const prices = emptyPrices();
  for (const row of pricing) prices[row.unit_type] = String(row.price);
  return {
    display_name: model.display_name || model.model_id,
    lifecycle_status: model.lifecycle_status ?? 'unknown',
    modalities: model.modalities ?? [],
    input_modalities: model.input_modalities?.length ? model.input_modalities : (model.modalities ?? []),
    output_modalities: model.output_modalities?.length ? model.output_modalities : (model.modalities ?? []),
    context_window: model.context_window ? String(model.context_window) : '',
    max_output_tokens: model.max_output_tokens ? String(model.max_output_tokens) : '',
    speed_tier: model.speed_tier ?? '',
    knowledge_cutoff: model.knowledge_cutoff ?? '',
    reasoning_supported: model.reasoning_supported ?? false,
    reasoning_token_support: model.reasoning_token_support ?? false,
    cache_supported: model.cache_supported ?? false,
    supports_tools: model.supports_tools,
    supports_json: model.supports_json,
    supports_vision: model.supports_vision,
    is_default: model.is_default,
    capabilitiesJson: JSON.stringify(model.capabilities ?? {}, null, 2),
    prices,
    currency: pricing[0]?.currency ?? 'USD',
  };
}

export function ProviderModelDetailsDialog({ open, onOpenChange, model, pricing, pricingComplete, onSaved }: Props) {
  const { allowed: canManageModels } = useHasPermission('ai.models.manage');
  const { allowed: pricingPermission } = useHasPermission('ai.pricing.manage');
  const [form, setForm] = useState<ModelForm | null>(null);

  useEffect(() => {
    if (model) setForm(buildInitialForm(model, pricing));
  }, [model, pricing]);

  const canManagePricing = pricingPermission && pricingComplete;
  const editable = canManageModels || canManagePricing;
  const relevantPricing = useMemo(
    () => pricing.filter((row) => row.model_id === model?.model_id),
    [model?.model_id, pricing],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!model || !form) return;
      const capabilities = JSON.parse(form.capabilitiesJson || '{}') as Record<string, unknown>;
      const { prices, currency, ...metadata } = form;
      const { prices: oldPrices, currency: oldCurrency, ...initial } = buildInitialForm(model, pricing);
      const changed = currency !== oldCurrency || PRICING_UNIT_TYPES.some(unit => prices[unit] !== oldPrices[unit]);
      const rows = canManagePricing && changed ? toPriceRows(form) : null;
      if (canManageModels && JSON.stringify(metadata) !== JSON.stringify(initial)) {
        await updateProviderModel({
          provider_id: model.provider_id,
          model_id: model.model_id,
          display_name: form.display_name,
          lifecycle_status: form.lifecycle_status,
          modalities: form.modalities,
          input_modalities: form.input_modalities,
          output_modalities: form.output_modalities,
          context_window: toNumberOrNull(form.context_window),
          max_output_tokens: toNumberOrNull(form.max_output_tokens),
          speed_tier: form.speed_tier.trim() || null,
          knowledge_cutoff: form.knowledge_cutoff || null,
          reasoning_supported: form.reasoning_supported,
          reasoning_token_support: form.reasoning_token_support,
          cache_supported: form.cache_supported,
          supports_tools: form.supports_tools,
          supports_json: form.supports_json,
          supports_vision: form.supports_vision,
          is_default: form.is_default,
          capabilities,
        });
      }
      if (rows) {
        await upsertProviderModelPricing({
          provider_id: model.provider_id,
          model_id: model.model_id,
          pricing: rows,
        });
      }
    },
    onSuccess: () => {
      notify.success('Model został zapisany.');
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => notify.error(`Nie udało się zapisać modelu: ${e.message}`),
  });

  if (!model || !form) return null;

  const set = <K extends keyof ModelForm>(key: K, value: ModelForm[K]) =>
    setForm((current) => current ? { ...current, [key]: value } : current);

  const toggleModality = (key: 'modalities' | 'input_modalities' | 'output_modalities', modality: ModelModality) => {
    const values = form[key];
    const next = values.includes(modality)
      ? values.filter((item) => item !== modality)
      : [...values, modality];
    set(key, next as ModelForm[typeof key]);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>{form.display_name || model.model_id}</SheetTitle>
          <SheetDescription className="font-mono">{model.model_id}</SheetDescription>
        </SheetHeader>

        <div className="space-y-6 py-4">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Nazwa">
              <Input value={form.display_name} onChange={(e) => set('display_name', e.target.value)} disabled={!canManageModels} />
            </Field>
            <Field label="Lifecycle">
              <Select
                value={form.lifecycle_status}
                onValueChange={(value) => set('lifecycle_status', value as ModelLifecycleStatus)}
                disabled={!canManageModels}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(MODEL_LIFECYCLE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Context window">
              <Input inputMode="numeric" value={form.context_window} onChange={(e) => set('context_window', e.target.value)} disabled={!canManageModels} />
            </Field>
            <Field label="Max output tokens">
              <Input inputMode="numeric" value={form.max_output_tokens} onChange={(e) => set('max_output_tokens', e.target.value)} disabled={!canManageModels} />
            </Field>
            <Field label="Speed">
              <Input value={form.speed_tier} onChange={(e) => set('speed_tier', e.target.value)} placeholder="np. fast, balanced, slow" disabled={!canManageModels} />
            </Field>
            <Field label="Knowledge cutoff">
              <Input type="date" value={form.knowledge_cutoff} onChange={(e) => set('knowledge_cutoff', e.target.value)} disabled={!canManageModels} />
            </Field>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-medium">Możliwości</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Toggle label="Tools" checked={form.supports_tools} disabled={!canManageModels} onChange={(v) => set('supports_tools', v)} />
              <Toggle label="JSON mode" checked={form.supports_json} disabled={!canManageModels} onChange={(v) => set('supports_json', v)} />
              <Toggle label="Vision" checked={form.supports_vision} disabled={!canManageModels} onChange={(v) => set('supports_vision', v)} />
              <Toggle label="Domyślny model" checked={form.is_default} disabled={!canManageModels} onChange={(v) => set('is_default', v)} />
              <Toggle label="Reasoning" checked={form.reasoning_supported} disabled={!canManageModels} onChange={(v) => set('reasoning_supported', v)} />
              <Toggle label="Reasoning tokens" checked={form.reasoning_token_support} disabled={!canManageModels} onChange={(v) => set('reasoning_token_support', v)} />
              <Toggle label="Cache" checked={form.cache_supported} disabled={!canManageModels} onChange={(v) => set('cache_supported', v)} />
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-3">
            <ModalityPicker label="Modalities" values={form.modalities} disabled={!canManageModels} onToggle={(m) => toggleModality('modalities', m)} />
            <ModalityPicker label="Input" values={form.input_modalities} disabled={!canManageModels} onToggle={(m) => toggleModality('input_modalities', m)} />
            <ModalityPicker label="Output" values={form.output_modalities} disabled={!canManageModels} onToggle={(m) => toggleModality('output_modalities', m)} />
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium">Cennik modelu</h3>
              <div className="w-24">
                <Input value={form.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} maxLength={3} disabled={!canManagePricing} />
              </div>
            </div>
            {!pricingComplete && <p role="alert">Nie potwierdzono kompletności cennika. Odśwież dane przed edycją cen.</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              {PRIMARY_PRICE_UNITS.map((unit) => (
                <Field key={unit} label={PRICING_UNIT_LABELS[unit]}>
                  <Input
                    inputMode="decimal"
                    value={form.prices[unit]}
                    onChange={(e) => set('prices', { ...form.prices, [unit]: e.target.value })}
                    disabled={!canManagePricing}
                  />
                </Field>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {PRICING_UNIT_TYPES.filter((unit) => !PRIMARY_PRICE_UNITS.includes(unit)).map((unit) => (
                <Field key={unit} label={PRICING_UNIT_LABELS[unit] ?? unit}>
                  <Input
                    inputMode="decimal"
                    value={form.prices[unit]}
                    onChange={(e) => set('prices', { ...form.prices, [unit]: e.target.value })}
                    disabled={!canManagePricing}
                  />
                </Field>
              ))}
            </div>
            {relevantPricing.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {relevantPricing.map((row) => (
                  <Badge key={row.id} variant="outline">
                    {PRICING_UNIT_LABELS[row.unit_type]}: {row.price} {row.currency}
                  </Badge>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <Label htmlFor="capabilities-json">Capabilities JSON</Label>
            <Textarea
              id="capabilities-json"
              className="min-h-40 font-mono text-xs"
              value={form.capabilitiesJson}
              onChange={(e) => set('capabilitiesJson', e.target.value)}
              disabled={!canManageModels}
            />
          </section>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Zamknij</Button>
          {editable && (
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              <Save className="mr-2 h-4 w-4" /> {saveMutation.isPending ? 'Zapisywanie…' : 'Zapisz'}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs uppercase text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-3 py-2">
      <Label className="text-sm">{label}</Label>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function ModalityPicker({ label, values, disabled, onToggle }: {
  label: string;
  values: ModelModality[];
  disabled: boolean;
  onToggle: (value: ModelModality) => void;
}) {
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      {MODEL_MODALITIES.map((modality) => (
        <label key={modality} className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={values.includes(modality)}
            disabled={disabled}
            onCheckedChange={(checked) => { if (checked !== 'indeterminate') onToggle(modality); }}
          />
          {modality}
        </label>
      ))}
    </div>
  );
}
