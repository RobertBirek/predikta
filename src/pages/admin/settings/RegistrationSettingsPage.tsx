import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';

type RegSettings = {
  id: string;
  allow_self_signup: boolean;
  allow_admin_creation: boolean;
  allow_email_invitation: boolean;
  default_role: string;
  require_email_verification: boolean;
};

export default function RegistrationSettingsPage() {
  const [settings, setSettings] = useState<RegSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('registration_settings').select('*').limit(1).single();
      if (data) setSettings(data as unknown as RegSettings);
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    const { error } = await supabase.from('registration_settings').update({
      allow_self_signup: settings.allow_self_signup,
      allow_admin_creation: settings.allow_admin_creation,
      allow_email_invitation: settings.allow_email_invitation,
      default_role: settings.default_role as "admin" | "super_admin" | "user",
      require_email_verification: settings.require_email_verification,
    }).eq('id', settings.id);
    setSaving(false);
    if (error) toast.error(error.message);
    else toast.success('Ustawienia zapisane');
  };

  if (loading) return <LoadingState title="Ładowanie ustawień rejestracji" />;

  return (
    <div className="space-y-6">
      <SettingsSection title="Metody rejestracji" description="Konfiguruj dostępne sposoby tworzenia kont">
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Samodzielna rejestracja</p>
            <p className="text-xs text-muted-foreground">Użytkownicy mogą sami tworzyć konta</p>
          </div>
          <Switch checked={settings?.allow_self_signup} onCheckedChange={(v) => setSettings(s => s ? { ...s, allow_self_signup: v } : s)} />
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Tworzenie przez admina</p>
            <p className="text-xs text-muted-foreground">Admin może tworzyć konta użytkowników</p>
          </div>
          <Switch checked={settings?.allow_admin_creation} onCheckedChange={(v) => setSettings(s => s ? { ...s, allow_admin_creation: v } : s)} />
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Zaproszenia email</p>
            <p className="text-xs text-muted-foreground">Wysyłanie zaproszeń na email</p>
          </div>
          <Switch checked={settings?.allow_email_invitation} onCheckedChange={(v) => setSettings(s => s ? { ...s, allow_email_invitation: v } : s)} />
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Weryfikacja email</p>
            <p className="text-xs text-muted-foreground">Wymagaj potwierdzenia adresu email</p>
          </div>
          <Switch checked={settings?.require_email_verification} onCheckedChange={(v) => setSettings(s => s ? { ...s, require_email_verification: v } : s)} />
        </div>
      </SettingsSection>

      <SettingsSection title="Domyślna rola" description="Rola przypisywana nowym użytkownikom">
        <SettingsField id="default-role" label="Rola">
          <Select value={settings?.default_role || 'user'} onValueChange={(v) => setSettings(s => s ? { ...s, default_role: v } : s)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        </SettingsField>
      </SettingsSection>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz ustawienia
      </Button>

      <SettingsHistoryList
        domain="registration_settings"
        title="Historia zmian ustawień rejestracji"
        description="Ostatnie modyfikacje konfiguracji rejestracji nowych użytkowników."
      />
    </div>
  );
}
