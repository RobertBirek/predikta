import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Save, TestTube, ShieldAlert } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { notifyAdmins } from '@/features/shared/helpers/notifyAdmins';
import { PasswordInput } from '@/components/PasswordInput';

type SmtpSafe = {
  id: string;
  host: string | null;
  port: number | null;
  username: string | null;
  encryption_type: string | null;
  sender_name: string | null;
  sender_email: string | null;
  is_active: boolean;
  password_display: string;
};

export default function SmtpSettingsPage() {
  const [smtp, setSmtp] = useState<SmtpSafe | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('smtp_settings_safe' as any).select('*').limit(1).single();
      if (data) {
        setSmtp({ ...(data as any), password_display: '••••••••' });
      }
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = () => {
    if (!smtp) return;

    if (smtp.is_active) {
      if (!smtp.host?.trim()) {
        toast.error('Host SMTP jest wymagany, gdy konfiguracja jest aktywna');
        return;
      }
      if (!smtp.sender_email?.includes('@')) {
        toast.error('Podaj poprawny email nadawcy');
        return;
      }
    }

    setConfirmSave(true);
  };

  const executeSave = async () => {
    if (!smtp) return;
    setSaving(true);
    const { error } = await supabase.rpc('update_smtp_settings', {
      _id: smtp.id,
      _host: smtp.host || '',
      _port: smtp.port || 587,
      _username: smtp.username || '',
      _password: smtp.password_display,
      _encryption_type: smtp.encryption_type || 'tls',
      _sender_name: smtp.sender_name || '',
      _sender_email: smtp.sender_email || '',
      _is_active: smtp.is_active,
    });
    setSaving(false);
    setConfirmSave(false);
    if (error) {
      toast.error('Nie udało się zapisać ustawień SMTP', { description: error.message });
    } else {
      await auditSafe('settings.updated', { entityType: 'smtp_settings', details: { key: 'smtp_settings', is_active: smtp.is_active, host: smtp.host, port: smtp.port } });
      toast.success('SMTP zapisany');

      const { data: { user } } = await supabase.auth.getUser();
      notifyAdmins({
        title: 'Zmiana konfiguracji SMTP',
        message: `Konfiguracja SMTP została zaktualizowana (host: ${smtp.host}, aktywna: ${smtp.is_active ? 'tak' : 'nie'}).`,
        type: 'warning',
        link: '/admin/settings/smtp',
        excludeUserId: user?.id,
      });
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    const { data, error } = await supabase.functions.invoke('test-smtp');
    setTesting(false);

    if (error || data?.error) {
      toast.error('Test połączenia SMTP nie powiódł się', { description: data?.error || error?.message });
      return;
    }

    if (data?.success) {
      toast.success(data.message || 'Połączenie SMTP działa poprawnie');
      return;
    }

    toast.error(data?.message || 'Połączenie SMTP nie działa');
  };

  const update = (field: string, value: any) => setSmtp(s => s ? { ...s, [field]: value } : s);

  if (loading) return <LoadingState title="Ładowanie ustawień SMTP" />;

  return (
    <div className="space-y-6">
      <SettingsSection title="Konfiguracja SMTP" description="Ustawienia serwera do wysyłania emaili">
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Status konfiguracji</p>
            <p className="text-xs text-muted-foreground">Włącz, aby aktywować wysyłanie emaili</p>
          </div>
          <Switch checked={smtp?.is_active} onCheckedChange={(v) => update('is_active', v)} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="smtp-host" label="Host">
            <Input id="smtp-host" value={smtp?.host || ''} onChange={(e) => update('host', e.target.value)} placeholder="smtp.gmail.com" />
          </SettingsField>
          <SettingsField id="smtp-port" label="Port">
            <Input id="smtp-port" type="number" value={smtp?.port || 587} onChange={(e) => update('port', parseInt(e.target.value))} />
          </SettingsField>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="smtp-user" label="Użytkownik">
            <Input id="smtp-user" value={smtp?.username || ''} onChange={(e) => update('username', e.target.value)} />
          </SettingsField>
          <SettingsField id="smtp-pass" label="Hasło">
            <PasswordInput
              id="smtp-pass"
              value={smtp?.password_display || ''}
              onChange={(e) => update('password_display', e.target.value)}
              onFocus={() => { if (smtp?.password_display === '••••••••') update('password_display', ''); }}
            />
          </SettingsField>
        </div>
        <SettingsField id="smtp-encryption" label="Szyfrowanie">
          <Select value={smtp?.encryption_type || 'tls'} onValueChange={(v) => update('encryption_type', v)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Brak</SelectItem>
              <SelectItem value="ssl">SSL</SelectItem>
              <SelectItem value="tls">TLS</SelectItem>
            </SelectContent>
          </Select>
        </SettingsField>

        {smtp?.encryption_type === 'none' && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive dark:border-destructive/30">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="font-medium">Brak szyfrowania — dane logowania SMTP będą przesyłane jawnym tekstem. Używaj tylko w środowisku testowym.</p>
            </div>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Nadawca" description="Dane wyświetlane jako nadawca emaili">
        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="smtp-sender-name" label="Nazwa nadawcy">
            <Input id="smtp-sender-name" value={smtp?.sender_name || ''} onChange={(e) => update('sender_name', e.target.value)} placeholder="Moja Aplikacja" />
          </SettingsField>
          <SettingsField id="smtp-sender-email" label="Email nadawcy">
            <Input id="smtp-sender-email" type="email" value={smtp?.sender_email || ''} onChange={(e) => update('sender_email', e.target.value)} placeholder="noreply@example.com" />
          </SettingsField>
        </div>
      </SettingsSection>

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Zmiana SMTP wpływa na cały system</p>
            <p className="text-xs mt-0.5 opacity-80">Reset hasła, zaproszenia i wszystkie e‑maile systemowe będą wysyłane przez tę konfigurację. Wykonaj test połączenia po każdym zapisie.</p>
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Zapisz SMTP
        </Button>
        <Button variant="outline" onClick={handleTestConnection} disabled={testing || saving}>
          {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <TestTube className="mr-2 h-4 w-4" />} Test połączenia
        </Button>
      </div>

      <SettingsHistoryList keys={['smtp_settings']} title="Historia zmian SMTP" />

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Zapisać konfigurację SMTP?"
        description="Zmiana konfiguracji SMTP wpłynie na wysyłanie wszystkich emaili systemowych: reset hasła, zaproszenia, powiadomienia. Błędna konfiguracja może uniemożliwić wysyłanie emaili."
        confirmLabel="Zapisz SMTP"
        confirmVariant="default"
        loading={saving}
        onConfirm={executeSave}
      />
    </div>
  );
}
