import {ScopeSelect} from "./ChatRouting";
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { notify, MSG } from '@/features/shared/helpers/messages';
import { getAiProvider, upsertRegisteredModel } from '@/lib/aiProvidersApi';
import { PRICING_UNIT_LABELS } from '@/features/ai-providers/constants';
import { formatPln } from './format';
import type { RegisteredModel, PricingUnitType } from '@/features/ai-providers/types';

const numberFmt = new Intl.NumberFormat('pl-PL');

type ModelParamsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: RegisteredModel | null;
};

/** Edit a registered model (display name, params, notes, enabled) and review the
 *  underlying capabilities and pricing pulled from the provider catalog. */
export function ModelParamsDialog({ open, onOpenChange, model }: ModelParamsDialogProps) {
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState('');
  const [notes, setNotes] = useState('');
  const [scope,setScope]=useState("all");
  const [paramsText, setParamsText] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (model) {
      setDisplayName(model.display_name ?? '');
      setNotes(model.notes ?? '');
      const {predikta_scope,...remaining}=model.params??{};
      setScope(String(predikta_scope??"all"));
      setParamsText(Object.keys(remaining).length ? JSON.stringify(remaining, null, 2) : '');
      setIsEnabled(model.is_enabled);
      setError(null);
    }
  }, [model]);

  const { data: providerDetail } = useQuery({
    queryKey: ['ai-provider', model?.provider_id, 'models'],
    queryFn: () => getAiProvider(model!.provider_id),
    enabled: open && !!model?.provider_id,
  });

  const catalogModel = providerDetail?.models.find((m) => m.model_id === model?.source_model_id);
  const pricing = (providerDetail?.pricing ?? []).filter((p) => p.model_id === model?.source_model_id);

  const mutation = useMutation({
    mutationFn: () => {
      let params: Record<string, unknown> = {};
      if (paramsText.trim()) params = JSON.parse(paramsText) as Record<string, unknown>;
      return upsertRegisteredModel({
        id: model!.id,
        category: model!.category,
        provider_id: model!.provider_id,
        source_model_id: model!.source_model_id,
        display_name: displayName.trim(),
        notes: notes.trim() || null,
        params: model!.category==="chat"?{...params,predikta_scope:scope}:params,
        is_enabled: isEnabled,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-registered-models'] });
      notify.success(MSG.SAVED, 'Zaktualizowano model.');
      onOpenChange(false);
    },
    onError: (e: Error) => notify.error(MSG.SAVE_ERROR, e.message),
  });

  const handleSubmit = () => {
    setError(null);
    if (paramsText.trim()) {
      try { JSON.parse(paramsText); } catch { setError('Parametry muszą być poprawnym JSON-em.'); return; }
    }
    mutation.mutate();
  };

  if (!model) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle>{model.display_name || model.source_model_id}</DialogTitle>
          <DialogDescription>Parametry, możliwości i cennik modelu.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto pr-1">
          {/* Capabilities (read-only, from provider catalog) */}
          <div className="flex flex-wrap gap-2">
            {catalogModel?.context_window != null && (
              <Badge variant="outline">Kontekst: {numberFmt.format(catalogModel.context_window)} tok.</Badge>
            )}
            {catalogModel?.max_output_tokens != null && (
              <Badge variant="outline">Maks. wyjście: {numberFmt.format(catalogModel.max_output_tokens)} tok.</Badge>
            )}
            {catalogModel?.supports_tools && <Badge variant="outline">Tools</Badge>}
            {catalogModel?.supports_vision && <Badge variant="outline">Vision</Badge>}
            {catalogModel?.supports_json && <Badge variant="outline">JSON</Badge>}
          </div>

          {/* Pricing (read-only) */}
          {pricing.length > 0 && (
            <div className="rounded-md border p-3">
              <p className="mb-2 text-sm font-medium">Cennik</p>
              <ul className="space-y-1 text-xs">
                {pricing.map((pr) => (
                  <li key={pr.id} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{PRICING_UNIT_LABELS[pr.unit_type as PricingUnitType] ?? pr.unit_type}</span>
                    <span className="tabular-nums">
                      {pr.price} {pr.currency}
                      {pr.price_pln != null && <span className="text-muted-foreground"> · {formatPln(pr.price_pln)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <SettingsField id="mp-display" label="Nazwa wyświetlana">
            <Input id="mp-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </SettingsField>

          {model.category==="chat"&&<ScopeSelect value={scope} onChange={setScope}/>}
          <SettingsField id="mp-params" label="Parametry (JSON)">
            <Textarea id="mp-params" value={paramsText} onChange={(e) => setParamsText(e.target.value)} rows={4} className="font-mono text-xs" placeholder="{}" />
          </SettingsField>

          <SettingsField id="mp-notes" label="Notatki">
            <Textarea id="mp-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </SettingsField>

          <div className="flex items-center justify-between">
            <span className="text-sm">Aktywny w sekcji</span>
            <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Anuluj</Button>
          <Button onClick={handleSubmit} disabled={mutation.isPending}>Zapisz</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
