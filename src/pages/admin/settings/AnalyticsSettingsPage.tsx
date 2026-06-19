import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { Input } from '@/components/ui/input';
import { FormActions } from '@/features/shared/forms/FormActions';
import { fetchAnalyticsSettings, saveAnalyticsSettings } from '@/features/analytics/api';
import { notify } from '@/features/shared/helpers/messages';

export default function AnalyticsSettingsPage() {
  const [gtmId, setGtmId] = useState('');
  const [gaId, setGaId] = useState('');
  const [saving, setSaving] = useState(false);
  const [_loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalyticsSettings().then((s) => {
      setGtmId(s.gtm_id);
      setGaId(s.ga_id);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveAnalyticsSettings({ gtm_id: gtmId, ga_id: gaId });
      notify.success('Ustawienia analityki zapisane');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Analityka i marketing" description="Google Tag Manager, Google Analytics" />
      <SettingsSection title="Google Analytics / Tag Manager">
        <SettingsField id="gtm" label="Google Tag Manager ID" hint="Np. GTM-XXXXXXX">
          <Input id="gtm" value={gtmId} onChange={(e) => setGtmId(e.target.value)} placeholder="GTM-" />
        </SettingsField>
        <SettingsField id="ga" label="Google Analytics ID" hint="Np. G-XXXXXXXXXX">
          <Input id="ga" value={gaId} onChange={(e) => setGaId(e.target.value)} placeholder="G-" />
        </SettingsField>
        <FormActions submitLabel="Zapisz" loading={saving} onSubmit={handleSave} submitType="button" />
      </SettingsSection>
    </div>
  );
}
