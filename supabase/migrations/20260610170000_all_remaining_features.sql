-- Cookies consent settings
create table if not exists cookie_consent_settings (
  id boolean primary key default true,
  enabled boolean not null default true,
  title text default 'Ta strona używa cookies',
  description text default 'Używamy plików cookie do analizy ruchu i personalizacji treści.',
  policy_link text default '/privacy-policy',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table cookie_consent_settings enable row level security;

create policy "cookie_consent_select" on cookie_consent_settings for select using (true);
create policy "cookie_consent_all_admin" on cookie_consent_settings for all using (true) with check (true);

insert into cookie_consent_settings (id) values (true)
on conflict (id) do nothing;

-- Section publish_at
alter table landing_sections
  add column if not exists publish_at timestamptz default null;

-- Section templates
create table if not exists landing_section_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  section_type text not null,
  content jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table landing_section_templates enable row level security;

create policy "landing_section_templates_select" on landing_section_templates for select using (true);
create policy "landing_section_templates_all_admin" on landing_section_templates for all using (true) with check (true);

-- Admin notifications (for new contact submissions, newsletter subs)
create table if not exists admin_notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  message text default '',
  link text default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table admin_notifications enable row level security;

create policy "admin_notifications_all" on admin_notifications for all using (true) with check (true);
