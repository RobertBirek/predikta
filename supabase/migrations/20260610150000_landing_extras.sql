-- Contact submissions
create table if not exists contact_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text default '',
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table contact_submissions enable row level security;

create policy "contact_submissions_all_admin"
  on contact_submissions for all
  using (true)
  with check (true);

create policy "contact_submissions_insert_public"
  on contact_submissions for insert
  with check (true);

-- Landing menu
create table if not exists landing_menu (
  id uuid primary key default gen_random_uuid(),
  location text not null check (location in ('navbar', 'footer')),
  label text not null,
  href text not null,
  sort_order integer not null default 0,
  is_external boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_landing_menu_location on landing_menu(location);

alter table landing_menu enable row level security;

create policy "landing_menu_select_public"
  on landing_menu for select
  using (true);

create policy "landing_menu_all_admin"
  on landing_menu for all
  using (true)
  with check (true);

-- Newsletter
create table if not exists newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table newsletter_subscribers enable row level security;

create policy "newsletter_subscribers_all_admin"
  on newsletter_subscribers for all
  using (true)
  with check (true);

create policy "newsletter_subscribers_insert_public"
  on newsletter_subscribers for insert
  with check (true);

-- Blog tags
create table if not exists blog_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique
);

create table if not exists blog_post_tags (
  post_id uuid not null references blog_posts(id) on delete cascade,
  tag_id uuid not null references blog_tags(id) on delete cascade,
  primary key (post_id, tag_id)
);

alter table blog_tags enable row level security;
alter table blog_post_tags enable row level security;

create policy "blog_tags_select_public" on blog_tags for select using (true);
create policy "blog_tags_all_admin" on blog_tags for all using (true) with check (true);
create policy "blog_post_tags_select_public" on blog_post_tags for select using (true);
create policy "blog_post_tags_all_admin" on blog_post_tags for all using (true) with check (true);

-- SEO settings
create table if not exists seo_settings (
  page text primary key,
  meta_title text default '',
  meta_description text default '',
  og_image text default ''
);

alter table seo_settings enable row level security;

create policy "seo_settings_select_public"
  on seo_settings for select
  using (true);

create policy "seo_settings_all_admin"
  on seo_settings for all
  using (true)
  with check (true);

-- Analytics settings
create table if not exists analytics_settings (
  id boolean primary key default true,
  gtm_id text default '',
  ga_id text default '',
  updated_at timestamptz not null default now()
);

alter table analytics_settings enable row level security;

create policy "analytics_settings_select_public"
  on analytics_settings for select
  using (true);

create policy "analytics_settings_all_admin"
  on analytics_settings for all
  using (true)
  with check (true);

insert into analytics_settings (id) values (true)
on conflict (id) do nothing;

-- Newsletter section content
alter table landing_sections
  add column if not exists custom_css text default null;
