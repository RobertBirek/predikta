# Social Media Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add global social media settings and a `social_links` section type to the page editor.

**Architecture:** Dedicated `social_media_settings` table (singleton row with JSONB `platforms` column) for global profile URLs. New `social_links` section fetches from this table and renders icon links. Admin settings page at `/admin/settings/social-media`.

**Tech Stack:** Supabase (SQL migration), React + TypeScript, lucide-react icons, react-hook-form + zod.

---

### Task 1: Database Migration

**Files:**
- Create: `supabase/migrations/20260617120000_social_media_settings.sql`

- [ ] **Step 1: Create migration file**

```sql
-- Migration: social_media_settings table
-- Date: 2026-06-17

create table if not exists social_media_settings (
  id uuid primary key default gen_random_uuid(),
  platforms jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table social_media_settings enable row level security;

create policy "social_media_settings_select"
  on social_media_settings for select
  using (true);

create policy "social_media_settings_insert"
  on social_media_settings for insert
  with check (true);

create policy "social_media_settings_update"
  on social_media_settings for update
  using (true);

-- Seed empty row so we can always upsert
insert into social_media_settings (platforms)
values ('{}'::jsonb);
```

---

### Task 2: API Layer for Social Media Settings

**Files:**
- Create: `src/features/landing/apiSocialMedia.ts`

- [ ] **Step 1: Create the API module**

```typescript
import { supabase } from '@/integrations/supabase/client';

export type SocialPlatforms = Record<string, string>;

export type SocialMediaSettings = {
  id: string;
  platforms: SocialPlatforms;
};

export async function fetchSocialMediaSettings(): Promise<SocialPlatforms> {
  const { data, error } = await supabase
    .from('social_media_settings')
    .select('platforms')
    .limit(1)
    .single();

  if (error) throw error;
  return (data?.platforms ?? {}) as SocialPlatforms;
}

export async function saveSocialMediaSettings(platforms: SocialPlatforms): Promise<void> {
  const { error } = await supabase
    .from('social_media_settings')
    .upsert({ platforms }, { onConflict: 'id' });

  if (error) throw error;
}
```

---

### Task 3: Social Links Section Component

**Files:**
- Create: `src/features/landing/sections/SocialLinksSection.tsx`

- [ ] **Step 1: Create the section component**

```typescript
import { useState, useEffect } from 'react';
import {
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  Youtube,
  Globe,
} from 'lucide-react';
import { fetchSocialMediaSettings, type SocialPlatforms } from '../apiSocialMedia';

type SocialLinksContent = {
  headline?: string;
  description?: string;
};

const PLATFORM_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  facebook: Facebook,
  twitter: Twitter,
  instagram: Instagram,
  linkedin: Linkedin,
  youtube: Youtube,
};

const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
};

export default function SocialLinksSection({
  content,
  className,
}: {
  content: Record<string, unknown>;
  className?: string;
}) {
  const c = content as unknown as SocialLinksContent;
  const [platforms, setPlatforms] = useState<SocialPlatforms>({});
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchSocialMediaSettings()
      .then(setPlatforms)
      .catch(() => setError(true));
  }, []);

  const entries = Object.entries(platforms).filter(([, url]) => url);

  if (error || entries.length === 0) return null;

  return (
    <section className={`py-12 ${className ?? ''}`}>
      <div className="container mx-auto px-4 text-center">
        {c.headline && (
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-2 max-w-2xl text-muted-foreground">{c.description}</p>
        )}
        <div className="mt-6 flex items-center justify-center gap-6">
          {entries.map(([platform, url]) => {
            const Icon = PLATFORM_ICONS[platform] ?? Globe;
            const label = PLATFORM_LABELS[platform] ?? platform;
            return (
              <a
                key={platform}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex h-12 w-12 items-center justify-center rounded-full border border-border transition-colors hover:bg-primary hover:text-primary-foreground"
                title={label}
              >
                <Icon className="h-5 w-5" />
                <span className="sr-only">{label}</span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
```

---

### Task 4: Register Social Links Section Type

**Files:**
- Modify: `src/features/landing/registry.ts`

- [ ] **Step 1: Add import and registry entry**

Add import (after line 12):
```typescript
import SocialLinksSection from './sections/SocialLinksSection';
```

Add registry entry (before closing `]` of `sectionRegistry`):
```typescript
  {
    type: 'social_links',
    label: 'Media społecznościowe',
    component: SocialLinksSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
    },
  },
```

---

### Task 5: Admin Settings Page

**Files:**
- Create: `src/pages/admin/settings/SocialMediaSettingsPage.tsx`

- [ ] **Step 1: Create the settings page**

```typescript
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
    } catch (e: any) {
      notify.error(MSG.SAVE_ERROR, e.message);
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
```

---

### Task 6: Register Route

**Files:**
- Modify: `src/features/routing/route-config.ts`
- Modify: `src/App.tsx`

- [ ] **Step 1: Add route meta to route-config.ts**

Add import for `Globe` icon — `Globe` is already imported (line 37).

Add route entry (after line 140, next to SEO):
```typescript
  { path: '/admin/settings/social-media', label: 'Media społecznościowe', icon: Globe, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 25, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Media społecznościowe'] },
```

- [ ] **Step 2: Add lazy import to App.tsx**

After line 60 (WidgetLabLibraryPage import):
```typescript
const SocialMediaSettingsPage = lazy(() => import("@/pages/admin/settings/SocialMediaSettingsPage"));
```

- [ ] **Step 3: Add route to App.tsx**

After line 220 (seo route), inside the `<Route path="/admin/settings" element={<AdminSettingsLayout />}>` block:
```tsx
                        <Route path="social-media" element={<SocialMediaSettingsPage />} />
```

---

### Task 7: Verify

- [ ] **Step 1: Run typecheck**

Run: `npm run typecheck`
Expected: No new type errors (existing pre-existing errors are acceptable).

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: No new lint errors.
