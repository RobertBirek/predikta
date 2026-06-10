create table if not exists landing_sections (
  id uuid primary key default gen_random_uuid(),
  page text not null default 'home',
  section_type text not null,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  content jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_landing_sections_page on landing_sections(page);
create index if not exists idx_landing_sections_sort on landing_sections(page, sort_order);

alter table landing_sections enable row level security;

create policy "landing_sections_select_public"
  on landing_sections for select
  using (is_published = true);

create policy "landing_sections_all_admin"
  on landing_sections for all
  using (true)
  with check (true);

create trigger set_landing_sections_updated_at
  before update on landing_sections
  for each row
  execute function extensions.moddatetime(updated_at);

create table if not exists blog_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique
);

create index if not exists idx_blog_categories_slug on blog_categories(slug);

alter table blog_categories enable row level security;

create policy "blog_categories_select_public"
  on blog_categories for select
  using (true);

create policy "blog_categories_all_admin"
  on blog_categories for all
  using (true)
  with check (true);

create table if not exists blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text default '',
  content text not null default '',
  featured_image text default '',
  author text default '',
  category_id uuid references blog_categories(id) on delete set null,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blog_posts_slug on blog_posts(slug);
create index if not exists idx_blog_posts_published on blog_posts(is_published, published_at desc);

alter table blog_posts enable row level security;

create policy "blog_posts_select_public"
  on blog_posts for select
  using (is_published = true);

create policy "blog_posts_all_admin"
  on blog_posts for all
  using (true)
  with check (true);

create trigger set_blog_posts_updated_at
  before update on blog_posts
  for each row
  execute function extensions.moddatetime(updated_at);
