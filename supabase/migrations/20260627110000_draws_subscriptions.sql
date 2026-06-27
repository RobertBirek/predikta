begin;

create table if not exists public.draw_user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  game_id uuid not null references public.draw_games(id) on delete cascade,
  notify_new_results boolean not null default true,
  notify_jackpots boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_user_subscriptions_user_game_unique unique (user_id, game_id)
);

alter table public.draw_user_subscriptions enable row level security;

create policy "Users can CRUD own subscriptions"
  on public.draw_user_subscriptions for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

commit;
