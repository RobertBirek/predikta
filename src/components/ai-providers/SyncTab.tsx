import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plug, RefreshCw } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { ToggleRow } from '@/components/ai-providers/utils';
import { SYNC_SCHEDULE_LABELS } from '@/features/ai-providers/constants';
import type { SyncSchedule } from '@/features/ai-providers/types';
import type { FormState } from '@/features/ai-providers/formTypes';

type SyncTabProps = {
  form: FormState;
  isEdit: boolean;
  canTest: boolean | undefined;
  canSync: boolean | undefined;
  testingConn: boolean;
  syncingModels: boolean;
  onSet: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  onTest: () => void;
  onSync: () => void;
};

export function SyncTab({ form, isEdit, canTest, canSync, testingConn, syncingModels, onSet, onTest, onSync }: SyncTabProps) {
  return (
    <SettingsSection title="Synchronizacja" description="Automatyzacja pobierania modeli i cennika.">
      <ToggleRow
        label="Automatycznie synchronizuj modele"
        value={form.sync_models}
        onChange={(v) => onSet('sync_models', v)}
      />
      <ToggleRow
        label="Automatycznie synchronizuj cennik"
        value={form.sync_pricing}
        onChange={(v) => onSet('sync_pricing', v)}
      />
      <ToggleRow
        label="Automatycznie synchronizuj status limitów / budżetu"
        hint="Tylko dla providerów wspierających odczyt budżetu (np. Anthropic, OpenAI billing)."
        value={form.sync_limits}
        onChange={(v) => onSet('sync_limits', v)}
      />
      <SettingsField id="prv-schedule" label="Harmonogram synchronizacji">
        <Select value={form.sync_schedule} onValueChange={(v) => onSet('sync_schedule', v as SyncSchedule)}>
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
          <Button variant="outline" type="button" onClick={onTest} disabled={testingConn || !isEdit}>
            <Plug className="mr-2 h-4 w-4" /> {testingConn ? 'Testowanie…' : 'Testuj połączenie'}
          </Button>
        )}
        {canSync && (
          <Button variant="outline" type="button" onClick={onSync} disabled={syncingModels || !isEdit}>
            <RefreshCw className="mr-2 h-4 w-4" /> {syncingModels ? 'Synchronizacja…' : 'Synchronizuj teraz'}
          </Button>
        )}
      </div>
      {!isEdit && (
        <p className="text-xs text-muted-foreground">Test i synchronizacja są dostępne po zapisaniu providera.</p>
      )}
    </SettingsSection>
  );
}
