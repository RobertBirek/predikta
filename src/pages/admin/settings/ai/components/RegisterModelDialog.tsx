import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { notify, MSG } from '@/features/shared/helpers/messages';
import { listAiProviders, getAiProvider, upsertRegisteredModel } from '@/lib/aiProvidersApi';
import { MODEL_CATEGORY_LABELS, MODEL_CATEGORY_ORDER } from '@/features/ai-providers/constants';
import type { ModelCategory } from '@/features/ai-providers/types';

type RegisterModelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selected section when opened from a specific category. */
  defaultCategory?: ModelCategory;
};

export function RegisterModelDialog({ open, onOpenChange, defaultCategory }: RegisterModelDialogProps) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<ModelCategory>(defaultCategory ?? 'chat');
  const [providerId, setProviderId] = useState<string>('');
  const [modelId, setModelId] = useState<string>('');
  const [displayName, setDisplayName] = useState('');
  const [notes, setNotes] = useState('');
  const [paramsText, setParamsText] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { data: providersData } = useQuery({
    queryKey: ['ai-providers', 'list'],
    queryFn: () => listAiProviders(),
    enabled: open,
  });
  const providers = providersData?.data ?? [];

  const { data: providerDetail } = useQuery({
    queryKey: ['ai-provider', providerId, 'models'],
    queryFn: () => getAiProvider(providerId),
    enabled: open && !!providerId,
  });
  const models = providerDetail?.models ?? [];

  const reset = () => {
    setCategory(defaultCategory ?? 'chat');
    setProviderId('');
    setModelId('');
    setDisplayName('');
    setNotes('');
    setParamsText('');
    setIsEnabled(true);
    setError(null);
  };

  const mutation = useMutation({
    mutationFn: () => {
      let params: Record<string, unknown> = {};
      if (paramsText.trim()) {
        params = JSON.parse(paramsText) as Record<string, unknown>;
      }
      return upsertRegisteredModel({
        category,
        provider_id: providerId,
        source_model_id: modelId,
        display_name: displayName.trim(),
        notes: notes.trim() || null,
        params,
        is_enabled: isEnabled,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-registered-models'] });
      notify.success(MSG.CREATED, 'Model dodany do sekcji.');
      reset();
      onOpenChange(false);
    },
    onError: (e: Error) => notify.error(MSG.SAVE_ERROR, e.message),
  });

  const handleSubmit = () => {
    setError(null);
    if (!providerId) { setError('Wybierz providera.'); return; }
    if (!modelId) { setError('Wybierz model.'); return; }
    if (paramsText.trim()) {
      try { JSON.parse(paramsText); } catch { setError('Parametry muszą być poprawnym JSON-em.'); return; }
    }
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Dodaj model do sekcji</DialogTitle>
          <DialogDescription>
            Przypisz model z dodanego providera do wybranej sekcji. Kolejność (fallback) ustawisz na liście.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SettingsField id="rm-category" label="Sekcja">
            <Select value={category} onValueChange={(v) => setCategory(v as ModelCategory)}>
              <SelectTrigger id="rm-category"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MODEL_CATEGORY_ORDER.map((c) => (
                  <SelectItem key={c} value={c}>{MODEL_CATEGORY_LABELS[c].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>

          <SettingsField id="rm-provider" label="Provider">
            <Select value={providerId} onValueChange={(v) => { setProviderId(v); setModelId(''); }}>
              <SelectTrigger id="rm-provider"><SelectValue placeholder="Wybierz providera" /></SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>

          <SettingsField
            id="rm-model"
            label="Model"
            hint={providerId && models.length === 0 ? 'Brak zsynchronizowanych modeli — uruchom „Synchronizuj modele" na providerze.' : undefined}
          >
            <Select value={modelId} onValueChange={(v) => {
              setModelId(v);
              const m = models.find((x) => x.model_id === v);
              if (m && !displayName) setDisplayName(m.display_name || m.model_id);
            }} disabled={!providerId}>
              <SelectTrigger id="rm-model"><SelectValue placeholder="Wybierz model" /></SelectTrigger>
              <SelectContent>
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.model_id}>{m.display_name || m.model_id}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>

          <SettingsField id="rm-display" label="Nazwa wyświetlana" hint="Opcjonalna — domyślnie nazwa modelu.">
            <Input id="rm-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="np. Główny chat" />
          </SettingsField>

          <SettingsField id="rm-params" label="Parametry (JSON)" hint="Opcjonalne nadpisania, np. {&quot;temperature&quot;: 0.2, &quot;max_output_tokens&quot;: 2048}">
            <Textarea id="rm-params" value={paramsText} onChange={(e) => setParamsText(e.target.value)} rows={3} className="font-mono text-xs" placeholder="{}" />
          </SettingsField>

          <SettingsField id="rm-notes" label="Notatki">
            <Textarea id="rm-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </SettingsField>

          <div className="flex items-center justify-between">
            <span className="text-sm">Aktywny w sekcji</span>
            <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Anuluj</Button>
          <Button onClick={handleSubmit} disabled={mutation.isPending}>Dodaj model</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
