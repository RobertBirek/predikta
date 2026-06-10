-- 1. Wielojęzyczność
alter table landing_sections add column if not exists translations jsonb default '{}';
alter table blog_posts add column if not exists translations jsonb default '{}';

-- 2. Animacje sekcji
alter table landing_sections add column if not exists animation text default '';
alter table landing_sections add column if not exists animation_delay integer default 0;

-- 3. Auto-reply contact form
alter table contact_submissions add column if not exists auto_reply_sent boolean not null default false;

create table if not exists auto_reply_templates (
  id boolean primary key default true,
  subject text default 'Dziękujemy za kontakt',
  body text default 'Otrzymaliśmy Twoją wiadomość. Odpowiemy najszybciej jak to możliwe.',
  is_active boolean not null default true
);

insert into auto_reply_templates (id) values (true) on conflict (id) do nothing;

alter table auto_reply_templates enable row level security;
create policy "auto_reply_templates_select" on auto_reply_templates for select using (true);
create policy "auto_reply_templates_all_admin" on auto_reply_templates for all using (true) with check (true);

-- 4. Double opt-in newsletter
alter table newsletter_subscribers add column if not exists confirmation_token text default '';
alter table newsletter_subscribers add column if not exists is_confirmed boolean not null default true;

-- 5. Bloki wielokrotnego użytku
create table if not exists reusable_blocks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  section_type text not null,
  content jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table reusable_blocks enable row level security;
create policy "reusable_blocks_select" on reusable_blocks for select using (true);
create policy "reusable_blocks_all_admin" on reusable_blocks for all using (true) with check (true);

-- 6. Strony chronione hasłem
alter table landing_sections add column if not exists password_hash text default '';

-- 7. Statystyki strony
create table if not exists page_analytics (
  id uuid primary key default gen_random_uuid(),
  page text not null,
  event_type text not null,
  session_id text default '',
  metadata jsonb default '{}',
  created_at timestamptz not null default now()
);

alter table page_analytics enable row level security;
create policy "page_analytics_select" on page_analytics for select using (true);
create policy "page_analytics_insert" on page_analytics for insert with check (true);
