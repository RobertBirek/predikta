import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Construction, Loader2 } from 'lucide-react';
import { useMaintenanceMode } from '@/hooks/useMaintenanceMode';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';

export default function MaintenanceSettingsPage() {
  const { maintenance, loading, setMaintenanceMode } = useMaintenanceMode();
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(maintenance.enabled);
    setMessage(maintenance.message || '');
  }, [maintenance]);

  const handleSave = async () => {
    setSaving(true);
    const { error } = await setMaintenanceMode(enabled, message);
    if (error) {
      toast.error('Nie udało się zapisać ustawień');
    } else {
      toast.success(enabled ? 'Tryb konserwacji włączony' : 'Tryb konserwacji wyłączony');
    }
    setSaving(false);
  };

  if (loading) {
    return <LoadingState title="Ładowanie ustawień konserwacji" />;
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Tryb konserwacji"
        description="Po włączeniu, użytkownicy (poza administratorami) zobaczą stronę serwisową i nie będą mieli dostępu do aplikacji."
      >
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-2 text-sm font-medium">
                <Construction className="h-4 w-4" />
                Włącz tryb konserwacji
              </p>
              <p className="text-xs text-muted-foreground">Blokuje dostęp dla zwykłych użytkowników</p>
              <StatusBadge variant="maintenance" status={enabled ? 'enabled' : 'disabled'} />
            </div>
            <Switch
              id="maintenance-toggle"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
          </div>

          <SettingsField id="maintenance-msg" label="Komunikat dla użytkowników (opcjonalny)">
            <Textarea
              id="maintenance-msg"
              placeholder="Trwają prace konserwacyjne. Prosimy spróbować ponownie później."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
            />
          </SettingsField>

          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Zapisz
          </Button>
      </SettingsSection>
    </div>
  );
}
