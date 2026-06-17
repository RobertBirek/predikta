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
