import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';

export default function CompanySettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<Record<string, any>>({});

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('app_settings').select('*').in('key', ['company_name', 'company_legal_name', 'company_address', 'company_city', 'company_postal_code', 'company_country', 'company_tax_id', 'company_bank_name', 'company_bank_account', 'company_email', 'company_phone', 'company_website']);
      const map: Record<string, any> = {};
      data?.forEach((s) => { map[s.key] = typeof s.value === 'string' ? s.value : JSON.stringify(s.value); });
      setSettings(map);
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const [key, value] of Object.entries(settings)) {
        await supabase.from('app_settings').upsert({ key, value: JSON.stringify(value), description: `Ustawienie firmy: ${key}` }, { onConflict: 'key' });
      }
      toast.success('Ustawienia zapisane');
    } catch (e: any) { toast.error(e.message); }
    setSaving(false);
  };

  const update = (key: string, value: string) => setSettings(s => ({ ...s, [key]: value }));

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Dane firmy</CardTitle>
          <CardDescription>Dane prawne i handlowe</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Nazwa firmy</Label><Input value={settings.company_name || ''} onChange={(e) => update('company_name', e.target.value)} /></div>
            <div className="space-y-2"><Label>Nazwa prawna</Label><Input value={settings.company_legal_name || ''} onChange={(e) => update('company_legal_name', e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>NIP</Label><Input value={settings.company_tax_id || ''} onChange={(e) => update('company_tax_id', e.target.value)} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Adres</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>Adres</Label><Input value={settings.company_address || ''} onChange={(e) => update('company_address', e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2"><Label>Miasto</Label><Input value={settings.company_city || ''} onChange={(e) => update('company_city', e.target.value)} /></div>
            <div className="space-y-2"><Label>Kod pocztowy</Label><Input value={settings.company_postal_code || ''} onChange={(e) => update('company_postal_code', e.target.value)} /></div>
            <div className="space-y-2"><Label>Kraj</Label><Input value={settings.company_country || ''} onChange={(e) => update('company_country', e.target.value)} /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Dane kontaktowe</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Email</Label><Input type="email" value={settings.company_email || ''} onChange={(e) => update('company_email', e.target.value)} /></div>
            <div className="space-y-2"><Label>Telefon</Label><Input value={settings.company_phone || ''} onChange={(e) => update('company_phone', e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Strona www</Label><Input value={settings.company_website || ''} onChange={(e) => update('company_website', e.target.value)} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Dane bankowe</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Nazwa banku</Label><Input value={settings.company_bank_name || ''} onChange={(e) => update('company_bank_name', e.target.value)} /></div>
            <div className="space-y-2"><Label>Numer konta</Label><Input value={settings.company_bank_account || ''} onChange={(e) => update('company_bank_account', e.target.value)} /></div>
          </div>
        </CardContent>
      </Card>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz ustawienia
      </Button>
    </div>
  );
}
