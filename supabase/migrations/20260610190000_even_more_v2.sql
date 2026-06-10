-- === 1. Webhook automations ===
create table if not exists webhook_automations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event text not null,
  target_url text not null,
  headers jsonb default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table webhook_automations enable row level security;
create policy "webhook_automations_select" on webhook_automations for select using (true);
create policy "webhook_automations_all_admin" on webhook_automations for all using (true) with check (true);

create table if not exists webhook_automation_logs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references webhook_automations(id) on delete cascade,
  event text not null,
  payload jsonb default '{}',
  response_status integer,
  response_body text,
  success boolean not null default false,
  created_at timestamptz not null default now()
);

alter table webhook_automation_logs enable row level security;
create policy "webhook_automation_logs_select" on webhook_automation_logs for select using (true);
create policy "webhook_automation_logs_all_admin" on webhook_automation_logs for all using (true) with check (true);

-- === 2. Conditional sections (auth_visibility) ===
alter table landing_sections add column if not exists auth_visibility text default 'all' check (auth_visibility in ('all', 'logged_in', 'logged_out'));

-- === 3. Live chat settings ===
create table if not exists live_chat_settings (
  id boolean primary key default true,
  enabled boolean not null default false,
  position text default 'right' check (position in ('left', 'right')),
  button_label text default 'Kontakt',
  button_color text default '#3b82f6',
  mode text default 'form' check (mode in ('form', 'link', 'whatsapp')),
  link_url text default '',
  whatsapp_number text default '',
  form_title text default 'Napisz do nas',
  form_placeholder text default 'Twoja wiadomość...',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into live_chat_settings (id, enabled) values (true, false) on conflict (id) do nothing;

alter table live_chat_settings enable row level security;
create policy "live_chat_settings_select" on live_chat_settings for select using (true);
create policy "live_chat_settings_all_admin" on live_chat_settings for all using (true) with check (true);

-- === 4. Landing page auto-ad injection ===
insert into ad_placements (code, name, is_enabled, mode) values ('landing_section_ad', 'Reklama w sekcjach strony', false, 'adsense') on conflict (code) do nothing;

-- Default ad_settings row
insert into ad_settings (id, is_enabled, adsense_client, hide_for_entitlement) values (gen_random_uuid(), false, '', '') on conflict do nothing;

-- Landing config: ad_injection_interval (0 = disabled)
alter table ad_settings add column if not exists landing_injection_interval integer default 0;
