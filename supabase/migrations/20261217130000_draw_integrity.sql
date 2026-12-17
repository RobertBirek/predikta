begin;

-- Kwalifikacja do weryfikacji nie zmienia archiwalnych wyników.
create table public.draw_result_reviews (
  result_id uuid primary key references public.draw_results(id) on delete cascade,
  reason text not null check(reason in ('identity','historical','tiers'))
);
alter table public.draw_result_reviews enable row level security;
create policy read_reviews on public.draw_result_reviews for select to authenticated,anon using(true);
grant select on public.draw_result_reviews to authenticated,anon;
revoke insert,update,delete,truncate on public.draw_result_reviews from authenticated,anon;
insert into public.draw_result_reviews
select r.id,case when lower(r.raw_payload#>>'{result,gameType}') <> replace(g.key,'_','') then 'identity' else 'tiers' end
from public.draw_games g join public.draw_results r on r.game_id=g.id
where g.key in ('lotto','lotto_plus','ekstra_pensja','ekstra_premia')
 and r.draw_date >= '2026-05-14 00:00Z' and r.draw_date < '2026-12-17 00:00Z'
 and not (g.key in ('ekstra_pensja','ekstra_premia') and r.draw_system_id=3659 or g.key='ekstra_pensja' and r.draw_system_id=3660 and lower(r.raw_payload#>>'{result,gameType}')='ekstrapensja');
insert into public.draw_result_reviews
select r.id,'historical' from public.draw_games g join public.draw_results r on r.game_id=g.id
where ((g.key='ekstra_premia' and r.draw_system_id in (1256,1257,1258,1259,1260,1261,1445,1446,1447,1448))
  or (g.key='kaskada' and r.draw_system_id in (1859,2958,3685,3693,3699,3714,4049,4418))
  or (g.key='keno' and r.draw_system_id in (200,399,598,797,996,1195,1394,1593,1792,1991,2190,2389,2588,2787,2986,3185,3384,3583,3782,3981,4180,4379,4578,4777,4976,5175,5374,5573,5772,5971,6170,6369,6568,6767,6966,7165,7364,7563,7762,7961,8160,8359,8558,8757,8956,9155,9354,9553,9752,9951,15921,37811,38010,38607,91266,91465,91664,92659,576657,577656,579654,580653,581652,582651,583713,584712,585711,586710,587709,588708,589707,590706,591705,592704,593703,594702,595701,596700,598549,599548,600547,602545,603544,604543,605542,607149,608148,609147,610146,611145,612144,613143,614142,615141,616140,617139,619125,620124,621123,622122,623121,623424,623445,623494,623543,623592,623626,624586,625585,626584,627583,628582,629581,630580,631579,632578,633577,634576,635575,636574,637573,638572,639774,640773,641772,642771,643770,644769,645768,646767,647766,648765,649764,651762,652761,700053,700252,700451,700650,700849,712789,766528,787955,789547,803676,803875,804074,805865,806661,813825,814621,817805,818402,819596,820193,820591,846461,847257,848650,852232,854222,865286,897611,899130,899571,899620,899669,899718,899767,899816,899865,899914,899963,900012,900061,900110,900159,900208,900257,900306,900355,900404,900453,900502,900551,900600,900649,900698,900747,900796,900845,900894,900943,900992,901041,901090,901139,901188,901237,901286,901335,901384,901433,901482,901531,901580,901629,901678,901727,901776,901825,901874,901923,901972,902021,902070,902119))
  or (g.key='lotto' and r.draw_system_id in (5064,5186))
  or (g.key='mini_lotto' and r.draw_system_id in (2,3,4,7,9,10,11,12,14,15,18,26,27,28,30,34,35,40,42,43,45,49,53,54,58,59,60,62,66,68,69,71,73,74,75,76,77,78,79,80,82,84,88,90,92,93,94,96,97,99,103,104,105,107,117,118,119,120,122,124,125,126,128)))
  and exists(select from unnest(r.main_numbers) n where n<g.main_numbers_min or n>g.main_numbers_max);

create function public.draw_review_count(snapshot public.draw_stats_snapshots)
returns bigint language sql stable security invoker set search_path='' as $$
  select count(*) from public.draw_result_reviews v join public.draw_results r on r.id=v.result_id
  where r.game_id=snapshot.game_id and v.reason <> 'tiers'
$$;
grant execute on function public.draw_review_count(public.draw_stats_snapshots) to authenticated,anon;

create or replace function public.draw_wallet_summary()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with j as (
    select coalesce(sum(cost),0) costs, coalesce(sum(win_amount),0) wins,
      count(*) played, count(*) filter(where win_amount>0) won
    from public.user_draw_journal where user_id=(select auth.uid()) and status <> 'draft'
  ), t as (
    select coalesce(sum(amount) filter(where category='deposit'),0) deposits,
      coalesce(sum(amount) filter(where category='withdrawal'),0) withdrawals
    from public.user_draw_transactions where user_id=(select auth.uid())
  )
  select jsonb_build_object('totalDeposits',deposits,'totalWithdrawals',withdrawals,
    'totalCosts',costs,'totalWinnings',wins,'balance',deposits-withdrawals-costs+wins,
    'roi',100*(wins-costs)/nullif(costs,0),'playedCount',played,'wonCount',won) from j,t
$$;

-- Każde wywołanie dotyczy jednego własnego zestawu. Limit REST nie obcina historii.
create or replace function public.check_draw_set(p_id uuid, p_favorite boolean)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with ticket as (
    select game_id,main_numbers,special_numbers from public.generated_sets
      where not p_favorite and id=p_id and user_id=(select auth.uid())
    union all
    select game_id,main_numbers,special_numbers from public.user_draw_favorites
      where p_favorite and id=p_id and user_id=(select auth.uid())
  ), distribution as (
    select (select count(*) from unnest(t.main_numbers) n where n=any(r.main_numbers)) hits,
      (select count(*) from unnest(t.special_numbers) n where n=any(r.special_numbers)) bonus,
      count(*) total,min(r.draw_date) first_draw,max(r.draw_date) last_draw
    from ticket t join public.draw_results r using(game_id)
    where not exists(select from public.draw_result_reviews v where v.result_id=r.id and reason <> 'tiers')
    group by 1,2
  )
  select jsonb_build_object('total',coalesce(sum(total),0),'first',min(first_draw),'last',max(last_draw),
    'counts',coalesce(jsonb_object_agg(hits||'+'||bonus,total),'{}'))
  from distribution having exists(select from ticket)
$$;
revoke all on function public.draw_wallet_summary(), public.check_draw_set(uuid,boolean) from public, anon;
grant execute on function public.draw_wallet_summary(), public.check_draw_set(uuid,boolean) to authenticated;

-- Istniejące zestawy pozostają dostępne do odczytu.
create or replace function public.validate_draw_ticket()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  g public.draw_games;
  low int;
  high int;
begin
  select * into strict g from public.draw_games where id=new.game_id;
  high := case when g.key in ('keno','multi_multi') then 10 else g.main_numbers_count end;
  low := case when g.key in ('keno','multi_multi') then 1 else coalesce(g.main_numbers_count_min,high) end;
  if cardinality(new.main_numbers) not between low and high
     or cardinality(new.special_numbers) <> g.special_numbers_count
     or cardinality(new.main_numbers) <> (select count(distinct n) from unnest(new.main_numbers) n
           where n between g.main_numbers_min and g.main_numbers_max)
     or cardinality(new.special_numbers) <> (select count(distinct n) from unnest(new.special_numbers) n
           where n between g.special_numbers_min and g.special_numbers_max)
     or array_ndims(new.main_numbers) > 1 or array_ndims(new.special_numbers) > 1
  then raise exception 'Liczby niezgodne z zasadami gry' using errcode='23514'; end if;
  return new;
end $$;
create trigger generated_sets_validate before insert or update of game_id,main_numbers,special_numbers on public.generated_sets
for each row execute function public.validate_draw_ticket();
create trigger favorites_validate before insert or update of game_id,main_numbers,special_numbers on public.user_draw_favorites
for each row execute function public.validate_draw_ticket();
commit;
