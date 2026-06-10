import { useEffect, useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FormActions } from '@/features/shared/forms/FormActions';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { fetchSeoSettings, saveSeoSetting } from '@/features/seo/api';
import { SEO_PAGES } from '@/features/seo/types';
import { notify } from '@/features/shared/helpers/messages';

export default function SeoSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<Record<string, { meta_title: string; meta_description: string; og_image: string }>>({});

  useEffect(() => {
    fetchSeoSettings().then((data) => {
      const map: Record<string, { meta_title: string; meta_description: string; og_image: string }> = {};
      data.forEach((s) => { map[s.page] = { meta_title: s.meta_title ?? '', meta_description: s.meta_description ?? '', og_image: s.og_image ?? '' }; });
      SEO_PAGES.forEach((p) => { if (!map[p.key]) map[p.key] = { meta_title: '', meta_description: '', og_image: '' }; });
      setSettings(map);
    }).finally(() => setLoading(false));
  }, []);

  const update = (page: string, key: string, val: string) => {
    setSettings((prev) => ({ ...prev, [page]: { ...prev[page], [key]: val } }));
  };

  const handleSave = async (page: string) => {
    setSaving(true);
    try {
      await saveSeoSetting(page, settings[page]);
      notify.success('SEO zapisane');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie SEO" />;

  return (
    <div>
      <PageHeader title="SEO" description="Ustawienia meta tagów dla stron publicznych" />
      <Tabs defaultValue="home">
        <TabsList>
          {SEO_PAGES.map((p) => (
            <TabsTrigger key={p.key} value={p.key}>{p.label}</TabsTrigger>
          ))}
        </TabsList>
        {SEO_PAGES.map((p) => (
          <TabsContent key={p.key} value={p.key} className="mt-4">
            <SettingsSection title={`SEO — ${p.label}`}>
              <SettingsField id={`${p.key}-title`} label="Tytuł (meta title)">
                <Input id={`${p.key}-title`} value={settings[p.key]?.meta_title ?? ''} onChange={(e) => update(p.key, 'meta_title', e.target.value)} />
              </SettingsField>
              <SettingsField id={`${p.key}-desc`} label="Opis (meta description)">
                <Textarea id={`${p.key}-desc`} value={settings[p.key]?.meta_description ?? ''} onChange={(e) => update(p.key, 'meta_description', e.target.value)} rows={3} />
              </SettingsField>
              <SettingsField id={`${p.key}-og`} label="Obraz OG">
                <Input id={`${p.key}-og`} value={settings[p.key]?.og_image ?? ''} onChange={(e) => update(p.key, 'og_image', e.target.value)} placeholder="URL obrazu" />
              </SettingsField>
              <FormActions submitLabel="Zapisz SEO" loading={saving} onSubmit={() => handleSave(p.key)} submitType="button" />
            </SettingsSection>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
