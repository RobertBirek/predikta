import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Save, TestTube } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';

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

  useEffect(() => {
    const fetch = async () => {
      // Use the safe view that excludes the password column
      const { data } = await supabase.from('smtp_settings_safe' as any).select('*').limit(1).single();
      if (data) {
        setSmtp({ ...(data as any), password_display: '••••••••' });
      }
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = async () => {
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
    if (error) {
      toast.error('Nie udało się zapisać ustawień SMTP', { description: error.message });
    } else {
      await auditSafe('settings.updated', { entityType: 'smtp_settings', details: { is_active: smtp.is_active, host: smtp.host, port: smtp.port } });
      toast.success('SMTP zapisany');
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

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Konfiguracja SMTP</CardTitle>
              <CardDescription>Ustawienia serwera do wysyłania emaili</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Label>Aktywny</Label>
              <Switch checked={smtp?.is_active} onCheckedChange={(v) => update('is_active', v)} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Host</Label><Input value={smtp?.host || ''} onChange={(e) => update('host', e.target.value)} placeholder="smtp.gmail.com" /></div>
            <div className="space-y-2"><Label>Port</Label><Input type="number" value={smtp?.port || 587} onChange={(e) => update('port', parseInt(e.target.value))} /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Użytkownik</Label><Input value={smtp?.username || ''} onChange={(e) => update('username', e.target.value)} /></div>
            <div className="space-y-2">
              <Label>Hasło</Label>
              <Input
                type="password"
                value={smtp?.password_display || ''}
                onChange={(e) => update('password_display', e.target.value)}
                onFocus={() => { if (smtp?.password_display === '••••••••') update('password_display', ''); }}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Szyfrowanie</Label>
            <Select value={smtp?.encryption_type || 'tls'} onValueChange={(v) => update('encryption_type', v)}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Brak</SelectItem>
                <SelectItem value="ssl">SSL</SelectItem>
                <SelectItem value="tls">TLS</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nadawca</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Nazwa nadawcy</Label><Input value={smtp?.sender_name || ''} onChange={(e) => update('sender_name', e.target.value)} placeholder="Moja Aplikacja" /></div>
            <div className="space-y-2"><Label>Email nadawcy</Label><Input type="email" value={smtp?.sender_email || ''} onChange={(e) => update('sender_email', e.target.value)} placeholder="noreply@example.com" /></div>
          </div>
        </CardContent>
      </Card>

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5" />
          <p>Zmiana SMTP wpływa na reset hasła, zaproszenia i wszystkie e‑maile systemowe. Test połączenia wykonaj po każdym zapisie.</p>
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

    </div>
  );
}
