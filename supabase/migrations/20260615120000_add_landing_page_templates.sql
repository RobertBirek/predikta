create table if not exists public.landing_page_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  description text default '',
  sections jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  source_widgetlab_asset_id text,
  source_widgetlab_slug text,
  created_at timestamptz not null default now()
);

create unique index if not exists landing_page_templates_source_widgetlab_asset_id_idx
  on public.landing_page_templates (source_widgetlab_asset_id);
