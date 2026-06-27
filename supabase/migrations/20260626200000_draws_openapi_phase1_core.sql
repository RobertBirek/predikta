begin;

create table if not exists public.draw_game_infos (
  game_id uuid primary key references public.draw_games(id) on delete cascade,
  external_game_type text not null,
  coupon_price_text text,
  draws_label text,
  next_draw_at timestamptz,
  closest_prize_value numeric(14, 2),
  closest_prize_pool_type text,
  play_site_path text,
  raw_payload jsonb not null default '{}',
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.draw_jackpot_snapshots (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.draw_games(id) on delete cascade,
  snapshot_at timestamptz not null,
  next_draw_at timestamptz,
  jackpot_value numeric(14, 2),
  jackpot_plus_value numeric(14, 2),
  source_ref text,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint draw_jackpot_snapshots_unique unique (game_id, snapshot_at)
);

create table if not exists public.draw_highest_wins (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.draw_games(id) on delete set null,
  external_game_type text not null,
  win_date_utc timestamptz,
  amount_fixed numeric(14, 2),
  bonus numeric(14, 2),
  place text,
  address text,
  rank text,
  source_ref text not null,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint draw_highest_wins_source_ref_unique unique (source_ref)
);

alter table public.draw_game_schedules add column if not exists end_time time;
alter table public.draw_game_schedules add column if not exists interval_minutes integer;

alter table public.draw_game_infos enable row level security;
alter table public.draw_jackpot_snapshots enable row level security;
alter table public.draw_highest_wins enable row level security;

create policy "Authenticated users can read draw_game_infos"
  on public.draw_game_infos for select
  to authenticated
  using (true);

create policy "Authenticated users can read draw_jackpot_snapshots"
  on public.draw_jackpot_snapshots for select
  to authenticated
  using (true);

create policy "Authenticated users can read draw_highest_wins"
  on public.draw_highest_wins for select
  to authenticated
  using (true);

create policy "Admin and service_role can manage draw_game_infos"
  on public.draw_game_infos for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()))
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_jackpot_snapshots"
  on public.draw_jackpot_snapshots for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()))
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_highest_wins"
  on public.draw_highest_wins for all
  to authenticated
  using (public.is_admin_or_super_admin(auth.uid()))
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Public can read draw_game_infos"
  on public.draw_game_infos for select
  to anon
  using (true);

create policy "Public can read draw_jackpot_snapshots"
  on public.draw_jackpot_snapshots for select
  to anon
  using (true);

create policy "Public can read draw_highest_wins"
  on public.draw_highest_wins for select
  to anon
  using (true);

create index if not exists idx_draw_game_infos_external_game_type on public.draw_game_infos (external_game_type);
create index if not exists idx_draw_jackpot_snapshots_game_snapshot on public.draw_jackpot_snapshots (game_id, snapshot_at desc);
create index if not exists idx_draw_highest_wins_game_date on public.draw_highest_wins (game_id, win_date_utc desc);
create index if not exists idx_draw_highest_wins_external_game_date on public.draw_highest_wins (external_game_type, win_date_utc desc);

insert into public.draw_games (
  id,
  key,
  name,
  main_numbers_count,
  main_numbers_min,
  main_numbers_max,
  special_numbers_count,
  special_numbers_min,
  special_numbers_max,
  timezone,
  rules_summary,
  ui_order
)
values
  (
    '11111111-1111-1111-1111-111111111006'::uuid,
    'lotto_plus',
    'Lotto Plus',
    6, 1, 49,
    0, null, null,
    'Europe/Warsaw',
    'Dodatkowa gra do Lotto z osobna pula wygranych.',
    6
  ),
  (
    '11111111-1111-1111-1111-111111111007'::uuid,
    'ekstra_premia',
    'Ekstra Premia',
    5, 1, 35,
    1, 1, 4,
    'Europe/Warsaw',
    'Dodatek do Ekstra Pensja z odrebna tabela nagrod.',
    7
  ),
  (
    '11111111-1111-1111-1111-111111111008'::uuid,
    'kaskada',
    'Kaskada',
    12, 1, 24,
    0, null, null,
    'Europe/Warsaw',
    'Dwa losowania dziennie, zestawy 12 z 24.',
    8
  ),
  (
    '11111111-1111-1111-1111-111111111009'::uuid,
    'keno',
    'Keno',
    10, 1, 70,
    0, null, null,
    'Europe/Warsaw',
    'Szybka gra z czestymi losowaniami.',
    9
  ),
  (
    '11111111-1111-1111-1111-111111111010'::uuid,
    'szybkie_600',
    'Szybkie 600',
    6, 1, 32,
    0, null, null,
    'Europe/Warsaw',
    'Szybka gra z odrebna struktura wygranych.',
    10
  )
on conflict (key) do nothing;

insert into public.draw_game_schedules (game_id, day_of_week, draw_time, end_time, interval_minutes, is_active)
select games.id, schedule.day_of_week, schedule.draw_time, schedule.end_time, schedule.interval_minutes, true
from (
  values
    ('lotto_plus', 2, '22:00'::time, null::time, null::integer),
    ('lotto_plus', 4, '22:00'::time, null::time, null::integer),
    ('lotto_plus', 6, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 0, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 1, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 2, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 3, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 4, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 5, '22:00'::time, null::time, null::integer),
    ('ekstra_premia', 6, '22:00'::time, null::time, null::integer),
    ('kaskada', 0, '14:00'::time, null::time, null::integer),
    ('kaskada', 0, '21:40'::time, null::time, null::integer),
    ('kaskada', 1, '14:00'::time, null::time, null::integer),
    ('kaskada', 1, '21:40'::time, null::time, null::integer),
    ('kaskada', 2, '14:00'::time, null::time, null::integer),
    ('kaskada', 2, '21:40'::time, null::time, null::integer),
    ('kaskada', 3, '14:00'::time, null::time, null::integer),
    ('kaskada', 3, '21:40'::time, null::time, null::integer),
    ('kaskada', 4, '14:00'::time, null::time, null::integer),
    ('kaskada', 4, '21:40'::time, null::time, null::integer),
    ('kaskada', 5, '14:00'::time, null::time, null::integer),
    ('kaskada', 5, '21:40'::time, null::time, null::integer),
    ('kaskada', 6, '14:00'::time, null::time, null::integer),
    ('kaskada', 6, '21:40'::time, null::time, null::integer)
) as schedule(game_key, day_of_week, draw_time, end_time, interval_minutes)
join public.draw_games games on games.key = schedule.game_key
where not exists (
  select 1
  from public.draw_game_schedules existing
  where existing.game_id = games.id
    and existing.day_of_week = schedule.day_of_week
    and existing.draw_time = schedule.draw_time
    and existing.end_time is not distinct from schedule.end_time
    and existing.interval_minutes is not distinct from schedule.interval_minutes
);

insert into public.draw_game_schedules (game_id, day_of_week, draw_time, end_time, interval_minutes, is_active)
select games.id, schedule.day_of_week, schedule.draw_time, schedule.end_time, schedule.interval_minutes, true
from (
  select 'keno'::text as game_key, day_of_week, '06:34'::time as draw_time, '23:54'::time as end_time, 4 as interval_minutes
  from generate_series(0, 6) as day_of_week

  union all

  select 'szybkie_600'::text as game_key, day_of_week, '06:36'::time as draw_time, '23:52'::time as end_time, 4 as interval_minutes
  from generate_series(0, 6) as day_of_week
) as schedule
join public.draw_games games on games.key = schedule.game_key
where not exists (
  select 1
  from public.draw_game_schedules existing
  where existing.game_id = games.id
    and existing.day_of_week = schedule.day_of_week
    and existing.draw_time = schedule.draw_time
    and existing.end_time is not distinct from schedule.end_time
    and existing.interval_minutes is not distinct from schedule.interval_minutes
);

commit;
