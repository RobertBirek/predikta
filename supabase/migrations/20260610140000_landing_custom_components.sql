alter table landing_sections
  add column if not exists component_code text default null,
  add column if not exists component_fields jsonb default null;

create table if not exists landing_section_types (
  id uuid primary key default gen_random_uuid(),
  type_key text not null unique,
  label text not null,
  component_code text not null,
  component_fields jsonb not null default '[]',
  created_at timestamptz not null default now()
);

alter table landing_section_types enable row level security;

create policy "landing_section_types_select"
  on landing_section_types for select
  using (true);

create policy "landing_section_types_all_admin"
  on landing_section_types for all
  using (true)
  with check (true);
