create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text default '',
  content text not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reviews_published on reviews(is_published);
create index if not exists idx_reviews_user on reviews(user_id);

alter table reviews enable row level security;

create policy "reviews_select_published"
  on reviews for select
  using (is_published = true);

create policy "reviews_insert_own"
  on reviews for insert
  with check (auth.uid() = user_id);

create policy "reviews_select_admin"
  on reviews for select
  using (true);

create policy "reviews_all_admin"
  on reviews for all
  using (true)
  with check (true);

create trigger set_reviews_updated_at
  before update on reviews
  for each row
  execute function extensions.moddatetime(updated_at);
