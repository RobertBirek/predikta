import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { KeyRound } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import type { AiProvider } from '@/features/ai-providers/types';
import type { FormState } from '@/features/ai-providers/formTypes';

type ConnectionTabProps = {
  form: FormState;
  errors: Record<string, string>;
  isEdit: boolean;
  original: AiProvider | null;
  isAzure: boolean;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  onSet: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
};

export function ConnectionTab({ form, errors, isEdit, original, isAzure, advancedOpen, onAdvancedOpenChange, onSet }: ConnectionTabProps) {
  return (
    <SettingsSection title="Połączenie" description="Adres endpointu i poświadczenia.">
      <SettingsField
        id="prv-url"
        label="Base URL"
        hint="Adres bazowy bez końcówki /v1 — wersja API jest doklejana automatycznie. Puste = domyślny endpoint dostawcy."
        error={errors.base_url}
      >
        <Input id="prv-url" value={form.base_url} onChange={(e) => onSet('base_url', e.target.value)} placeholder="https://api.openai.com" />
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
              <Switch id="rotate" checked={form.rotate_secret} onCheckedChange={(v) => onSet('rotate_secret', v)} />
            </div>
          )}
        </div>
        {(form.rotate_secret || !isEdit) && (
          <Input
            type="password"
            value={form.api_key_new}
            onChange={(e) => onSet('api_key_new', e.target.value)}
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
          <Input id="prv-org" value={form.organization_id} onChange={(e) => onSet('organization_id', e.target.value)} />
        </SettingsField>
        <SettingsField id="prv-proj" label="Project ID (opcjonalnie)">
          <Input id="prv-proj" value={form.project_id} onChange={(e) => onSet('project_id', e.target.value)} />
        </SettingsField>
        <SettingsField id="prv-ws" label="Workspace ID (opcjonalnie)">
          <Input id="prv-ws" value={form.workspace_id} onChange={(e) => onSet('workspace_id', e.target.value)} />
        </SettingsField>
        <SettingsField
          id="prv-region"
          label={isAzure ? 'Region' : 'Region (opcjonalnie)'}
          hint={isAzure ? 'Wymagany dla Azure OpenAI.' : undefined}
          error={errors.region}
        >
          <Input id="prv-region" value={form.region} onChange={(e) => onSet('region', e.target.value)} />
        </SettingsField>
        {isAzure && (
          <SettingsField id="prv-dep" label="Deployment name" hint="Wymagane dla Azure OpenAI." error={errors.deployment_name}>
            <Input id="prv-dep" value={form.deployment_name} onChange={(e) => onSet('deployment_name', e.target.value)} />
          </SettingsField>
        )}
      </div>

      <Collapsible open={advancedOpen} onOpenChange={onAdvancedOpenChange} className="rounded-md border">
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
              onChange={(e) => onSet('extra_headers', e.target.value)}
              className="font-mono text-xs"
            />
          </SettingsField>
        </CollapsibleContent>
      </Collapsible>
    </SettingsSection>
  );
}
