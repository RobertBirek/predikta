import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Save, TestTube } from 'lucide-react';

type SmtpRow = {
  id: string;
  host: string | null;
  port: number | null;
  username: string | null;
  password: string | null;
  encryption_type: string | null;
  sender_name: string | null;
  sender_email: string | null;
  is_active: boolean;
};

export default function SmtpSettingsPage() {
  const [smtp, setSmtp] = useState<SmtpRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('smtp_settings').select('*').limit(1).single();
      if (data) setSmtp(data as unknown as SmtpRow);
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = async () => {
    if (!smtp) return;
    setSaving(true);
    const { error } = await supabase.from('smtp_settings').update({
      host: smtp.host,
      port: smtp.port,
      username: smtp.username,
      password: smtp.password,
      encryption_type: smtp.encryption_type,
      sender_name: smtp.sender_name,
      sender_email: smtp.sender_email,
      is_active: smtp.is_active,
    }).eq('id', smtp.id);
    setSaving(false);
    if (error) toast.error(error.message);
    else toast.success('SMTP zapisany');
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
            <div className="space-y-2"><Label>Hasło</Label><Input type="password" value={smtp?.password || ''} onChange={(e) => update('password', e.target.value)} /></div>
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

      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Zapisz SMTP
        </Button>
        <Button variant="outline" onClick={() => toast.info('Test połączenia SMTP zostanie zaimplementowany w kolejnym etapie')}>
          <TestTube className="mr-2 h-4 w-4" /> Test połączenia
        </Button>
      </div>
    </div>
  );
}
