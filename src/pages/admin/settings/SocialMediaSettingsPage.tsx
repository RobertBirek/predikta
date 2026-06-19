import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Save, Plus, Trash2, Facebook, Twitter, Instagram, Linkedin, Youtube, Globe } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { notify, MSG } from '@/features/shared/helpers/messages';

const WELL_KNOWN_PLATFORMS = [
  { key: 'facebook', label: 'Facebook', icon: Facebook },
  { key: 'instagram', label: 'Instagram', icon: Instagram },
  { key: 'twitter', label: 'X (Twitter)', icon: Twitter },
  { key: 'linkedin', label: 'LinkedIn', icon: Linkedin },
  { key: 'youtube', label: 'YouTube', icon: Youtube },
  { key: 'tiktok', label: 'TikTok', icon: Globe },
  { key: 'threads', label: 'Threads', icon: Globe },
  { key: 'snapchat', label: 'Snapchat', icon: Globe },
] as const;

type PlatformEntry = { key: string; url: string };

export default function SocialMediaSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [platforms, setPlatforms] = useState<PlatformEntry[]>([]);
  const [customKeys, setCustomKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase
        .from('social_media_settings')
        .select('platforms')
        .limit(1)
        .single();
      const map: Record<string, string> = (data?.platforms ?? {}) as Record<string, string>;
      const entries: PlatformEntry[] = [];
      const custom = new Set<string>();

      for (const p of WELL_KNOWN_PLATFORMS) {
        entries.push({ key: p.key, url: map[p.key] ?? '' });
      }
      for (const [key, url] of Object.entries(map)) {
        if (!WELL_KNOWN_PLATFORMS.some((p) => p.key === key)) {
          entries.push({ key, url });
          custom.add(key);
        }
      }

      setPlatforms(entries);
      setCustomKeys(custom);
      setLoading(false);
    };
    fetch();
  }, []);

  const handleChange = (key: string, url: string) => {
    setPlatforms((prev) => prev.map((p) => (p.key === key ? { ...p, url } : p)));
  };

  const handleAddCustom = () => {
    const key = `custom_${Date.now()}`;
    setPlatforms((prev) => [...prev, { key, url: '' }]);
    setCustomKeys((prev) => new Set(prev).add(key));
  };

  const handleRemoveCustom = (key: string) => {
    setPlatforms((prev) => prev.filter((p) => p.key !== key));
    setCustomKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const obj: Record<string, string> = {};
      for (const p of platforms) {
        if (p.url) obj[p.key] = p.url;
      }
      const { error } = await supabase
        .from('social_media_settings')
        .upsert({ platforms: obj }, { onConflict: 'id' });
      if (error) throw error;
      notify.success(MSG.SAVED);
    } catch (e: unknown) {
      notify.error(MSG.SAVE_ERROR, e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie ustawień social media" />;

  const isCustom = (key: string) => customKeys.has(key);

  const iconFor = (key: string) => {
    const found = WELL_KNOWN_PLATFORMS.find((p) => p.key === key);
    const Icon = found?.icon ?? Globe;
    return <Icon className="h-4 w-4" />;
  };

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Media społecznościowe"
        description="Dodaj linki do profili społecznościowych. Zostaną one użyte w sekcji 'Media społecznościowe' na stronach landingowych."
      >
        <div className="space-y-4">
          {platforms.map((p) => (
            <div key={p.key} className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-md border bg-muted">
                {iconFor(p.key)}
              </div>
              <div className="flex flex-1 items-center gap-2">
                <Label className="min-w-24 text-sm font-medium">
                  {WELL_KNOWN_PLATFORMS.find((wk) => wk.key === p.key)?.label ?? p.key}
                </Label>
                <Input
                  placeholder="https://..."
                  value={p.url}
                  onChange={(e) => handleChange(p.key, e.target.value)}
                />
              </div>
              {isCustom(p.key) && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemoveCustom(p.key)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </div>

        <Button variant="outline" size="sm" className="mt-4" onClick={handleAddCustom}>
          <Plus className="mr-2 h-4 w-4" /> Dodaj platformę
        </Button>
      </SettingsSection>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz ustawienia
      </Button>
    </div>
  );
}
