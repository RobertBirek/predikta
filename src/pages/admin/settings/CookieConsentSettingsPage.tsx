import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { FormActions } from '@/features/shared/forms/FormActions';
import { fetchCookieSettings, saveCookieSettings } from '@/features/cookies/api';
import { notify } from '@/features/shared/helpers/messages';

export default function CookieConsentSettingsPage() {
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [policyLink, setPolicyLink] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCookieSettings().then((s) => {
      setEnabled(s.enabled);
      setTitle(s.title);
      setDescription(s.description);
      setPolicyLink(s.policy_link);
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveCookieSettings({ enabled, title, description, policy_link: policyLink });
      notify.success('Ustawienia cookies zapisane');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Cookies / RODO" description="Baner zgody na pliki cookie" />
      <SettingsSection title="Ustawienia banera">
        <div className="flex items-center gap-2 mb-4">
          <Switch id="enabled" checked={enabled} onCheckedChange={setEnabled} />
          <label htmlFor="enabled" className="text-sm">Pokaż baner cookies</label>
        </div>
        <SettingsField id="title" label="Tytuł">
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </SettingsField>
        <SettingsField id="desc" label="Opis">
          <Textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </SettingsField>
        <SettingsField id="link" label="Link do polityki">
          <Input id="link" value={policyLink} onChange={(e) => setPolicyLink(e.target.value)} />
        </SettingsField>
        <FormActions submitLabel="Zapisz" loading={saving} onSubmit={handleSave} submitType="button" />
      </SettingsSection>
    </div>
  );
}
