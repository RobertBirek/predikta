-- Shared virtual tickets, no user identifiers. A round is frozen before its result.
create table public.draw_lab_rounds (
 id uuid primary key default gen_random_uuid(),
 game_id uuid not null references public.draw_games(id) on delete cascade,
 saved_at timestamptz not null default clock_timestamp(),
 trained_until timestamptz not null,
 picks jsonb not null check(jsonb_typeof(picks)='object'),
 result_id uuid references public.draw_results(id) on delete cascade,
 check(trained_until<saved_at),
 unique(game_id,result_id)
);
create unique index draw_lab_one_pending on public.draw_lab_rounds(game_id) where result_id is null;
create index draw_lab_by_date on public.draw_lab_rounds(game_id,saved_at desc);
alter table public.draw_lab_rounds enable row level security;
revoke all on public.draw_lab_rounds from anon,authenticated,public;
grant select,insert,update on public.draw_lab_rounds to service_role;

create function public.advance_draw_lab(p_game uuid,p_last timestamptz,p_picks jsonb)
returns text language plpgsql set search_path=public as $$
declare pending public.draw_lab_rounds; target uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_game::text,221));
 if p_last>=clock_timestamp() or exists(select from draw_results where game_id=p_game and draw_date>p_last and draw_date<=clock_timestamp()
   and not exists(select from draw_result_reviews where result_id=draw_results.id and reason<>'tiers')) then return 'stale'; end if;
 select * into pending from draw_lab_rounds where game_id=p_game and result_id is null for update;
 if found then
   select d.id into target from draw_results d where d.game_id=p_game and d.draw_date>pending.saved_at and d.draw_date<=p_last
     and not exists(select from draw_result_reviews where result_id=d.id and reason<>'tiers')
     order by d.draw_date,d.id limit 1;
   if target is null then return 'waiting'; end if;
   update draw_lab_rounds set result_id=target where id=pending.id;
 end if;
 insert into draw_lab_rounds(game_id,trained_until,picks) values(p_game,p_last,p_picks);
 return case when target is null then 'started' else 'settled' end;
end $$;
revoke all on function public.advance_draw_lab(uuid,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.advance_draw_lab(uuid,timestamptz,jsonb) to service_role;
