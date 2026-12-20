create or replace view public.qualified_draw_results with (security_invoker=true) as
  select r.id,r.game_id,r.draw_date,r.draw_system_id,r.main_numbers,r.special_numbers,
    r.source_type,r.source_ref,r.synced_at,r.updated_at
  from public.draw_results r
  where not exists (select from public.draw_result_reviews v where v.result_id=r.id and v.reason<>'tiers');
revoke all on public.qualified_draw_results from public,anon,authenticated,service_role;
grant select on public.qualified_draw_results to anon,authenticated,service_role;

create or replace function public.compute_draw_gaps(p_game_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with ranked as (
    select main_numbers,row_number() over(order by draw_date desc,id desc)-1 as gap
      from public.qualified_draw_results where game_id=p_game_id
  ), freq as (
    select n,min(gap) as ago,count(*) as cnt from ranked,lateral unnest(main_numbers) n group by n
  )
  select coalesce(jsonb_object_agg(nums.n,jsonb_build_object(
    'gaps_ago',coalesce(f.ago,-1),'count',coalesce(f.cnt,0),
    'status',case when f.ago is null then 'never' when f.ago<3 then 'hot' when f.ago<=15 then 'normal' else 'cold' end
  )),'{}'::jsonb)
  from public.draw_games g cross join lateral generate_series(g.main_numbers_min,g.main_numbers_max) nums(n)
  left join freq f using(n) where g.id=p_game_id;
$$;

-- Trigger przyrostowy utrzymuje bilans całego archiwum. Odjęcie tylko
-- wykluczonych rekordów podczas odczytu działa też przy kaskadowym DELETE.
create or replace function public.compute_draw_statistics(p_game_id uuid,p_snapshot_type text default 'frequency')
returns uuid language plpgsql security definer set search_path='' as $$
declare
  game public.draw_games;
  raw_total integer;
  cached jsonb;
  excluded integer;
  first_draw timestamptz;
  last_draw timestamptz;
  main_freq jsonb;
  special_freq jsonb;
  hot jsonb;
  cold jsonb;
  sid uuid;
begin
  select * into strict game from public.draw_games where id=p_game_id;
  lock table public.draw_results in access share mode;
  insert into public.draw_frequency_state(game_id) values(p_game_id) on conflict do nothing;
  select total_draws,counts into strict raw_total,cached from public.draw_frequency_state
    where game_id=p_game_id for no key update;
  if raw_total is null then
    select count(*) into raw_total from public.draw_results where game_id=p_game_id;
    select coalesce(jsonb_agg(t),'[]') into cached from (
      select special,num,count(*) as freq from (
        select false as special,unnest(main_numbers) as num from public.draw_results where game_id=p_game_id
        union all
        select true,unnest(special_numbers) from public.draw_results where game_id=p_game_id and cardinality(special_numbers)>0
      ) expanded group by special,num
    ) t;
    update public.draw_frequency_state set total_draws=raw_total,counts=cached where game_id=p_game_id;
  end if;

  with omitted as materialized (
    select r.main_numbers,r.special_numbers from public.draw_result_reviews v
      join public.draw_results r on r.id=v.result_id where v.reason<>'tiers' and r.game_id=p_game_id
  ), adjusted as (
    select * from jsonb_to_recordset(cached) as c(special boolean,num integer,freq bigint)
    union all select false,unnest(main_numbers),-1 from omitted
    union all select true,unnest(special_numbers),-1 from omitted
  ), frequencies as (
    select special,num,sum(freq)::bigint as freq from adjusted group by special,num having sum(freq)>0
  ), ranked as (
    select num,freq,row_number() over(order by freq desc,num) as pos from frequencies where not special
  ), least_common as (
    select n.num,coalesce(f.freq,0) as freq from generate_series(game.main_numbers_min,game.main_numbers_max) n(num)
    left join ranked f using(num) order by coalesce(f.freq,0),n.num limit 5
  )
  select (select count(*) from omitted),
    jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos),
    jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos) filter(where pos<=5),
    (select jsonb_agg(jsonb_build_object('number',num,'count',freq) order by freq,num) from least_common),
    (select jsonb_agg(jsonb_build_object('number',num,'count',freq) order by freq desc,num)
       from frequencies where special and game.special_numbers_count>0)
    into excluded,main_freq,hot,cold,special_freq from ranked;
  if raw_total>excluded then
    select draw_date into first_draw from public.qualified_draw_results where game_id=p_game_id order by draw_date limit 1;
    select draw_date into last_draw from public.qualified_draw_results where game_id=p_game_id order by draw_date desc limit 1;
  else cold:='[]'; end if;
  insert into public.draw_stats_snapshots(game_id,snapshot_type,date_from,date_to,total_draws,
    frequency_main,frequency_special,hot_numbers,cold_numbers,summary_json,computed_at)
  values(p_game_id,p_snapshot_type,first_draw,last_draw,raw_total-excluded,
    coalesce(main_freq,'[]'),coalesce(special_freq,'[]'),coalesce(hot,'[]'),coalesce(cold,'[]'),
    jsonb_build_object('game_name',game.name,'main_range',format('%s-%s',game.main_numbers_min,game.main_numbers_max),
      'main_count',game.main_numbers_count,'special_count',game.special_numbers_count,'excluded',excluded),
    clock_timestamp()) returning id into sid;
  return sid;
end $$;
revoke all on function public.compute_draw_statistics(uuid,text) from public,anon,authenticated;
grant execute on function public.compute_draw_statistics(uuid,text) to service_role;

create or replace function public.refresh_review_statistics() returns trigger
language plpgsql security definer set search_path='' as $$
declare changes text; game uuid;
begin
  changes:=case tg_op
    when 'INSERT' then 'select result_id from added'
    when 'DELETE' then 'select result_id from removed'
    when 'UPDATE' then 'select result_id from added union select result_id from removed'
  end;
  for game in execute 'select distinct r.game_id from ('||changes||') v join public.draw_results r on r.id=v.result_id order by 1'
  loop
    perform public.compute_draw_statistics(game);
  end loop;
  return null;
end $$;
revoke all on function public.refresh_review_statistics() from public,anon,authenticated;
create or replace trigger review_stats_insert after insert on public.draw_result_reviews
  referencing new table as added for each statement execute function public.refresh_review_statistics();
create or replace trigger review_stats_update after update on public.draw_result_reviews
  referencing old table as removed new table as added for each statement execute function public.refresh_review_statistics();
create or replace trigger review_stats_delete after delete on public.draw_result_reviews
  referencing old table as removed for each statement execute function public.refresh_review_statistics();
do $$
declare game uuid;
begin
  for game in select distinct r.game_id from public.draw_result_reviews v join public.draw_results r on r.id=v.result_id
    where v.reason<>'tiers' order by 1
  loop perform public.compute_draw_statistics(game); end loop;
end $$;
