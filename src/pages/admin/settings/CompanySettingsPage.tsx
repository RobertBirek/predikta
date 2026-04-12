import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';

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

  if (loading) return <LoadingState title="Ładowanie danych firmy" />;

  return (
    <div className="space-y-6">
      <SettingsSection title="Dane firmy" description="Dane prawne i handlowe">
        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="company_name" label="Nazwa firmy">
            <Input id="company_name" value={settings.company_name || ''} onChange={(e) => update('company_name', e.target.value)} />
          </SettingsField>
          <SettingsField id="company_legal_name" label="Nazwa prawna">
            <Input id="company_legal_name" value={settings.company_legal_name || ''} onChange={(e) => update('company_legal_name', e.target.value)} />
          </SettingsField>
        </div>
        <SettingsField id="company_tax_id" label="NIP">
          <Input id="company_tax_id" value={settings.company_tax_id || ''} onChange={(e) => update('company_tax_id', e.target.value)} />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title="Adres">
        <SettingsField id="company_address" label="Adres">
          <Input id="company_address" value={settings.company_address || ''} onChange={(e) => update('company_address', e.target.value)} />
        </SettingsField>
        <div className="grid grid-cols-3 gap-4">
          <SettingsField id="company_city" label="Miasto">
            <Input id="company_city" value={settings.company_city || ''} onChange={(e) => update('company_city', e.target.value)} />
          </SettingsField>
          <SettingsField id="company_postal_code" label="Kod pocztowy">
            <Input id="company_postal_code" value={settings.company_postal_code || ''} onChange={(e) => update('company_postal_code', e.target.value)} />
          </SettingsField>
          <SettingsField id="company_country" label="Kraj">
            <Input id="company_country" value={settings.company_country || ''} onChange={(e) => update('company_country', e.target.value)} />
          </SettingsField>
        </div>
      </SettingsSection>

      <SettingsSection title="Dane kontaktowe">
        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="company_email" label="Email">
            <Input id="company_email" type="email" value={settings.company_email || ''} onChange={(e) => update('company_email', e.target.value)} />
          </SettingsField>
          <SettingsField id="company_phone" label="Telefon">
            <Input id="company_phone" value={settings.company_phone || ''} onChange={(e) => update('company_phone', e.target.value)} />
          </SettingsField>
        </div>
        <SettingsField id="company_website" label="Strona www">
          <Input id="company_website" value={settings.company_website || ''} onChange={(e) => update('company_website', e.target.value)} />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title="Dane bankowe">
        <div className="grid grid-cols-2 gap-4">
          <SettingsField id="company_bank_name" label="Nazwa banku">
            <Input id="company_bank_name" value={settings.company_bank_name || ''} onChange={(e) => update('company_bank_name', e.target.value)} />
          </SettingsField>
          <SettingsField id="company_bank_account" label="Numer konta">
            <Input id="company_bank_account" value={settings.company_bank_account || ''} onChange={(e) => update('company_bank_account', e.target.value)} />
          </SettingsField>
        </div>
      </SettingsSection>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz ustawienia
      </Button>
    </div>
  );
}
