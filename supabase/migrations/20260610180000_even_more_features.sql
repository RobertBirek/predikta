-- === 1. A/B testing sekcji ===
create table if not exists landing_ab_tests (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references landing_sections(id) on delete cascade,
  name text not null,
  variants jsonb not null default '[]',
  weights jsonb not null default '[]',
  impressions integer not null default 0,
  clicks integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table landing_ab_tests enable row level security;
drop policy if exists "ab_tests_select" on landing_ab_tests;
create policy "ab_tests_select" on landing_ab_tests for select using (true);
drop policy if exists "ab_tests_all_admin" on landing_ab_tests;
create policy "ab_tests_all_admin" on landing_ab_tests for all using (true) with check (true);

-- === 2. Przekierowania 301 ===
create table if not exists redirect_rules (
  id uuid primary key default gen_random_uuid(),
  source_path text not null unique,
  target_url text not null,
  status_code integer not null default 301,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table redirect_rules enable row level security;
drop policy if exists "redirect_rules_select" on redirect_rules;
create policy "redirect_rules_select" on redirect_rules for select using (true);
drop policy if exists "redirect_rules_all_admin" on redirect_rules;
create policy "redirect_rules_all_admin" on redirect_rules for all using (true) with check (true);

-- === 3. Wersjonowanie sekcji ===
create table if not exists section_versions (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references landing_sections(id) on delete cascade,
  content jsonb not null default '{}',
  custom_css text default '',
  label text default '',
  created_at timestamptz not null default now()
);

alter table section_versions enable row level security;
drop policy if exists "section_versions_select" on section_versions;
create policy "section_versions_select" on section_versions for select using (true);
drop policy if exists "section_versions_all_admin" on section_versions;
create policy "section_versions_all_admin" on section_versions for all using (true) with check (true);

-- === 4. Strony błędów ===
create table if not exists error_pages (
  id uuid primary key default gen_random_uuid(),
  error_code text not null unique,
  headline text default '',
  description text default '',
  button_text text default 'Strona główna',
  button_link text default '/',
  background_color text default '#0f172a',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into error_pages (error_code, headline, description) values
  ('404', 'Strona nie znaleziona', 'Przepraszamy, strona której szukasz nie istnieje.'),
  ('403', 'Brak dostępu', 'Nie masz uprawnień do wyświetlenia tej strony.'),
  ('500', 'Błąd serwera', 'Coś poszło nie tak. Spróbuj ponownie później.')
on conflict (error_code) do nothing;

alter table error_pages enable row level security;
drop policy if exists "error_pages_select" on error_pages;
create policy "error_pages_select" on error_pages for select using (true);
drop policy if exists "error_pages_all_admin" on error_pages;
create policy "error_pages_all_admin" on error_pages for all using (true) with check (true);

-- === 5. Pasek ogłoszeń ===
create table if not exists announcement_bar (
  id boolean primary key default true,
  enabled boolean not null default false,
  text text default '',
  link_url text default '',
  link_text text default 'Dowiedz się więcej',
  background_color text default '#3b82f6',
  text_color text default '#ffffff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into announcement_bar (id, enabled) values (true, false) on conflict (id) do nothing;

alter table announcement_bar enable row level security;
drop policy if exists "announcement_bar_select" on announcement_bar;
create policy "announcement_bar_select" on announcement_bar for select using (true);
drop policy if exists "announcement_bar_all_admin" on announcement_bar;
create policy "announcement_bar_all_admin" on announcement_bar for all using (true) with check (true);

-- === 6. Formularze niestandardowe ===
create table if not exists custom_forms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  fields jsonb not null default '[]',
  submit_button_text text default 'Wyślij',
  success_message text default 'Dziękujemy! Formularz został wysłany.',
  notification_email text default '',
  webhook_url text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table custom_forms enable row level security;
drop policy if exists "custom_forms_select" on custom_forms;
create policy "custom_forms_select" on custom_forms for select using (true);
drop policy if exists "custom_forms_all_admin" on custom_forms;
create policy "custom_forms_all_admin" on custom_forms for all using (true) with check (true);

create table if not exists custom_form_submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references custom_forms(id) on delete cascade,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table custom_form_submissions enable row level security;
drop policy if exists "custom_form_submissions_select" on custom_form_submissions;
create policy "custom_form_submissions_select" on custom_form_submissions for select using (true);
drop policy if exists "custom_form_submissions_all_admin" on custom_form_submissions;
create policy "custom_form_submissions_all_admin" on custom_form_submissions for all using (true) with check (true);

-- === 7. Favicon / manifest ===
alter table branding_settings add column if not exists favicon_url text default '';
alter table branding_settings add column if not exists manifest_theme_color text default '#0f172a';
alter table branding_settings add column if not exists manifest_background_color text default '#ffffff';

-- === 8. Analityka sekcji ===
create table if not exists section_analytics (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references landing_sections(id) on delete cascade,
  event_type text not null,
  metadata jsonb default '{}',
  created_at timestamptz not null default now()
);

alter table section_analytics enable row level security;
drop policy if exists "section_analytics_select" on section_analytics;
create policy "section_analytics_select" on section_analytics for select using (true);
drop policy if exists "section_analytics_insert" on section_analytics;
create policy "section_analytics_insert" on section_analytics for insert with check (true);

-- === 9. Tryb konserwacji ===
-- page_content jest przechowywane w JSON `app_settings.value` pod kluczem
-- `maintenance_mode`, więc nie wymaga osobnej migracji schematu.
