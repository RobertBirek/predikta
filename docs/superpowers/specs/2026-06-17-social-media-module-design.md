# Social Media Module for Page Editor

**Date:** 2026-06-17
**Status:** Approved

## Overview

Add a social media module to the page editor. Global social media profile URLs managed in admin settings, rendered via a new `social_links` section type in the landing page builder.

## Components

### 1. Database Migration

New table `social_media_settings` (singleton row):

```sql
create table social_media_settings (
  id uuid primary key default gen_random_uuid(),
  platforms jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table social_media_settings enable row level security;
create policy "social_media_settings_select" on social_media_settings for select using (true);
create policy "social_media_settings_insert" on social_media_settings for insert with check (true);
create policy "social_media_settings_update" on social_media_settings for update using (true);

insert into social_media_settings (platforms) values ('{}'::jsonb);
```

`platforms` stores `{ "facebook": "https://facebook.com/...", "instagram": "https://instagram.com/...", ... }`.

### 2. Admin Settings Page

- Route: `/admin/settings/social-media`
- Nav group: "Ogólne" (next to Firma, Branding, SEO)
- Form with pre-defined well-known platforms plus dynamic add/remove for custom ones
- Each platform row: name (readonly for predefined, editable for custom), URL input, delete button
- Saves via upsert into `social_media_settings`
- Icon: `Globe` from lucide-react
- Pattern: follows `CompanySettingsPage` (simple `useState` + direct supabase calls)

### 3. Social Links Section Type

Registry entry in `features/landing/registry.ts`:
- type: `social_links`
- label: `Media społecznościowe`
- schema: `headline` (text), `description` (textarea)
- component: `SocialLinksSection`

Component (`features/landing/sections/SocialLinksSection.tsx`):
- Fetches platforms from `social_media_settings` on render
- Renders horizontal row of icon links with tooltips
- Icons from `lucide-react`: `Facebook`, `Twitter`, `Instagram`, `Linkedin`, `Youtube`, `Globe` (fallback)
- Opens in new tab with `rel="noopener noreferrer"`
- Handles missing/empty platforms gracefully (shows nothing or a message)

### 4. API Layer

New file `features/landing/apiSocialMedia.ts`:
- `fetchSocialMediaSettings()` — `select * from social_media_settings limit 1`
- `saveSocialMediaSettings(platforms)` — upsert into `social_media_settings`

## Route Registration

- `APP_ROUTES`: `{ path: '/admin/settings/social-media', label: 'Media społecznościowe', icon: Globe, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 25, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Media społecznościowe'] }`
- `App.tsx`: lazy import + route under `AdminSettingsLayout`

## Error Handling

- Empty platforms: section renders nothing (or optional fallback text)
- Failed fetch: section silently shows nothing
- Failed save: error toast notification, form stays editable with unsaved data
- Invalid URL validation on save (must start with `https://`)
