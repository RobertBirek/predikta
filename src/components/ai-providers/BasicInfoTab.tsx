import { presets } from "@/features/ai-providers/routing";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { PROVIDER_TYPE_LABELS } from "@/features/ai-providers/constants";
import type { AiProviderType } from "@/features/ai-providers/types";
import type { FormState } from "@/features/ai-providers/formTypes";

type BasicInfoTabProps = {
  form: FormState;
  errors: Record<string, string>;
  isEdit: boolean;
  helpText: string | undefined;
  onSet: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
};

export function BasicInfoTab({ form, errors, isEdit, helpText, onSet }: BasicInfoTabProps) {
  return (
    <SettingsSection title="Dane podstawowe" description="Identyfikacja providera w systemie.">
      {!isEdit && (
        <div className="space-y-2">
          <h3 className="font-semibold">Wybierz dostawcę</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {presets.map(([name, type, url]) => (
              <button
                type="button"
                className="border rounded-lg p-2 text-sm text-left hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10"
                key={name}
                aria-pressed={form.name === name && form.provider_type === type}
                onClick={() => {
                  onSet("name", name);
                  onSet("provider_type", type);
                  onSet("base_url", url);
                  onSet("api_key_new", "");
                  onSet("deployment_name", "");
                  onSet("region", "");
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Wybór uzupełnia typ i adres oraz czyści poprzedni klucz. W zakładce Połączenie podaj klucz. Azure i Ollama
            wymagają własnego adresu HTTPS dostępnego z serwera.
          </p>
        </div>
      )}
      <SettingsField
        id="prv-name"
        label="Nazwa wewnętrzna"
        hint="Wyświetlana w panelu administracyjnym."
        error={errors.name}
      >
        <Input id="prv-name" value={form.name} onChange={(e) => onSet("name", e.target.value)} />
      </SettingsField>
      <SettingsField id="prv-type" label="Typ providera">
        <Select
          value={form.provider_type}
          onValueChange={(v) => onSet("provider_type", v as AiProviderType)}
          disabled={isEdit}
        >
          <SelectTrigger id="prv-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PROVIDER_TYPE_LABELS).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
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
          <Label htmlFor="prv-active" className="text-sm font-medium">
            Aktywny
          </Label>
          <p className="text-xs text-muted-foreground">
            Wyłączony provider nie będzie dostępny dla przyszłych modułów AI.
          </p>
        </div>
        <Switch id="prv-active" checked={form.is_enabled} onCheckedChange={(v) => onSet("is_enabled", v)} />
      </div>
      <SettingsField id="prv-desc" label="Opis (opcjonalnie)">
        <Textarea
          id="prv-desc"
          rows={2}
          value={form.description}
          onChange={(e) => onSet("description", e.target.value)}
        />
      </SettingsField>
    </SettingsSection>
  );
}
