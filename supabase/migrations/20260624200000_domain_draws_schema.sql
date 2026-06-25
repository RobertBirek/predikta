-- Domain: draws – neutral draw-analysis module for Predikta
-- Naming is neutral; no operator brands, game names, or protected trademarks.

begin;

-- 1. draw_games – abstract draw game definitions
create table if not exists public.draw_games (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  name text not null,
  main_numbers_count integer not null check (main_numbers_count > 0),
  main_numbers_min integer not null default 1,
  main_numbers_max integer not null check (main_numbers_max >= main_numbers_min),
  special_numbers_count integer not null default 0,
  special_numbers_min integer,
  special_numbers_max integer,
  timezone text not null default 'Europe/Warsaw',
  is_active boolean not null default true,
  rules_summary text,
  ui_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_games_key_unique unique (key)
);

alter table public.draw_games enable row level security;

create policy "Authenticated users can read draw_games"
  on public.draw_games for select
  to authenticated
  using (true);

-- 2. draw_game_schedules – draw day/time rules per game
create table if not exists public.draw_game_schedules (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete cascade,
  day_of_week integer not null check (day_of_week between 0 and 6),
  draw_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.draw_game_schedules enable row level security;

create policy "Authenticated users can read draw_game_schedules"
  on public.draw_game_schedules for select
  to authenticated
  using (true);

-- 3. draw_results – historical draw results
create table if not exists public.draw_results (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete restrict,
  draw_system_id bigint not null,
  draw_date timestamptz not null,
  main_numbers integer[] not null,
  special_numbers integer[] not null default '{}',
  source_type text not null default 'api',
  source_ref text,
  dedupe_key text not null,
  raw_payload jsonb not null default '{}',
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_results_game_draw_unique unique (game_id, draw_system_id),
  constraint draw_results_dedupe_unique unique (dedupe_key)
);

alter table public.draw_results enable row level security;

create policy "Authenticated users can read draw_results"
  on public.draw_results for select
  to authenticated
  using (true);

-- 4. draw_result_tiers – prize tiers per draw
create table if not exists public.draw_result_tiers (
  id uuid primary key default gen_random_uuid(),
  draw_result_id uuid not null references public.draw_results(id) on delete cascade,
  tier_code text not null,
  tier_label text not null,
  winners_count bigint,
  prize_amount numeric(14, 2),
  currency text not null default 'PLN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_result_tiers_draw_tier_unique unique (draw_result_id, tier_code)
);

alter table public.draw_result_tiers enable row level security;

create policy "Authenticated users can read draw_result_tiers"
  on public.draw_result_tiers for select
  to authenticated
  using (true);

-- 5. draw_stats_snapshots – computed statistical snapshots
create table if not exists public.draw_stats_snapshots (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete cascade,
  snapshot_type text not null,
  date_from timestamptz,
  date_to timestamptz,
  total_draws integer not null default 0,
  frequency_main jsonb not null default '[]',
  frequency_special jsonb not null default '[]',
  hot_numbers jsonb not null default '[]',
  cold_numbers jsonb not null default '[]',
  summary_json jsonb not null default '{}',
  computed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.draw_stats_snapshots enable row level security;

create policy "Authenticated users can read draw_stats_snapshots"
  on public.draw_stats_snapshots for select
  to authenticated
  using (true);

-- 6. generated_sets – user-generated number sets
create table if not exists public.generated_sets (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  generation_mode text not null,
  main_numbers integer[] not null,
  special_numbers integer[] not null default '{}',
  filters_json jsonb not null default '{}',
  ai_used boolean not null default false,
  disclaimer_shown boolean not null default true,
  comparison_group_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.generated_sets enable row level security;

create policy "Users can CRUD own generated_sets"
  on public.generated_sets for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 7. user_draw_journal – private journal entries
create table if not exists public.user_draw_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  game_id uuid not null references public.draw_games(id) on delete restrict,
  title text not null,
  main_numbers integer[] not null,
  special_numbers integer[] not null default '{}',
  play_date timestamptz,
  cost numeric(12, 2),
  win_amount numeric(12, 2),
  status text not null default 'draft',
  tags jsonb not null default '[]',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_draw_journal enable row level security;

create policy "Users can CRUD own journal entries"
  on public.user_draw_journal for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 8. user_draw_favorites – saved favorite number sets
create table if not exists public.user_draw_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  game_id uuid not null references public.draw_games(id) on delete restrict,
  label text,
  main_numbers integer[] not null,
  special_numbers integer[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_draw_favorites enable row level security;

create policy "Users can CRUD own favorites"
  on public.user_draw_favorites for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 9. user_draw_transactions – financial records for journal entries
create table if not exists public.user_draw_transactions (
  id uuid primary key default gen_random_uuid(),
  journal_entry_id uuid not null references public.user_draw_journal(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(12, 2) not null,
  type text not null,
  description text,
  created_at timestamptz not null default now()
);

alter table public.user_draw_transactions enable row level security;

create policy "Users can CRUD own transactions"
  on public.user_draw_transactions for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 10. draw_imports – CSV import jobs
create table if not exists public.draw_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  game_id uuid references public.draw_games(id) on delete set null,
  import_type text not null,
  file_name text not null,
  storage_path text,
  status text not null default 'uploaded',
  mapping_json jsonb not null default '{}',
  summary_json jsonb not null default '{}',
  error_count integer not null default 0,
  processed_count integer not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.draw_imports enable row level security;

create policy "Users can read own imports"
  on public.draw_imports for select
  to authenticated
  using (user_id = auth.uid());

-- 11. draw_sync_jobs – external data synchronization jobs
create table if not exists public.draw_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.draw_games(id) on delete set null,
  job_type text not null,
  trigger_type text not null default 'manual',
  status text not null default 'queued',
  date_from timestamptz,
  date_to timestamptz,
  attempts_count integer not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  logs_json jsonb not null default '[]',
  records_created integer not null default 0,
  records_updated integer not null default 0,
  records_skipped integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.draw_sync_jobs enable row level security;

create policy "Authenticated users can read draw_sync_jobs"
  on public.draw_sync_jobs for select
  to authenticated
  using (true);

-- 12. draw_ai_explanations – AI-generated analysis with disclaimer
create table if not exists public.draw_ai_explanations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  game_id uuid not null references public.draw_games(id) on delete restrict,
  generated_set_id uuid references public.generated_sets(id) on delete set null,
  provider text,
  model text,
  prompt text,
  explanation text,
  disclaimer_shown boolean not null default true,
  consent_given boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.draw_ai_explanations enable row level security;

create policy "Users can read own ai explanations"
  on public.draw_ai_explanations for select
  to authenticated
  using (user_id = auth.uid());

-- Indexes for common queries
create index if not exists idx_draw_results_game_date on public.draw_results (game_id, draw_date desc);
create index if not exists idx_draw_stats_game_snapshot on public.draw_stats_snapshots (game_id, snapshot_type);
create index if not exists idx_generated_sets_user_game on public.generated_sets (user_id, game_id, created_at desc);
create index if not exists idx_user_draw_journal_user_game on public.user_draw_journal (user_id, game_id, play_date desc);
create index if not exists idx_draw_imports_user on public.draw_imports (user_id, created_at desc);
create index if not exists idx_draw_sync_jobs_game_status on public.draw_sync_jobs (game_id, status);
create index if not exists idx_draw_ai_explanations_user on public.draw_ai_explanations (user_id, created_at desc);

-- Helper function: check if user is admin or super_admin
create or replace function public.is_admin_or_super_admin(uid uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = uid
    and role in ('admin', 'super_admin')
  );
$$;

-- Grant write access to service_role and admin for system tables
create policy "Admin and service_role can manage draw_games"
  on public.draw_games for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_game_schedules"
  on public.draw_game_schedules for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_results"
  on public.draw_results for insert
  to authenticated
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_result_tiers"
  on public.draw_result_tiers for insert
  to authenticated
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_stats_snapshots"
  on public.draw_stats_snapshots for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_sync_jobs"
  on public.draw_sync_jobs for insert
  to authenticated
  with check (public.is_admin_or_super_admin(auth.uid()));

-- Public (anon) read for reference data
create policy "Public can read draw_games"
  on public.draw_games for select
  to anon
  using (true);

create policy "Public can read draw_results"
  on public.draw_results for select
  to anon
  using (true);

create policy "Public can read draw_stats_snapshots"
  on public.draw_stats_snapshots for select
  to anon
  using (true);

create policy "Public can read draw_sync_jobs"
  on public.draw_sync_jobs for select
  to anon
  using (true);

commit;
