-- Uruchamiaj przez run.sh. Wymaga sesji psql z tabelą tymczasową plan.
set local lock_timeout = '3s';
set local statement_timeout = '90s';
lock table public.draw_results, public.draw_result_tiers, public.draw_result_reviews in share row exclusive mode;
create schema if not exists draw_repair_private;
revoke all on schema draw_repair_private from public, anon, authenticated, service_role;
create table if not exists draw_repair_private.backup (
  batch text, result_id uuid, original jsonb not null, tiers jsonb not null,
  primary key (batch, result_id)
);
create temp view current_state as
select p.*, r.id result_id,r.game_id, to_jsonb(r) original,
       coalesce((select jsonb_agg(to_jsonb(t)) from public.draw_result_tiers t where t.draw_result_id=r.id),'[]') tiers,
       jsonb_build_object('main',r.main_numbers,'special',r.special_numbers,'type',r.raw_payload#>>'{result,gameType}',
         'tiers',coalesce((select jsonb_object_agg(tier_code,jsonb_build_array(winners_count,prize_amount))
                  from public.draw_result_tiers where draw_result_id=r.id and currency='PLN'),'{}')) actual
from plan p join public.draw_games g using(key)
join public.draw_results r on r.game_id=g.id and r.draw_system_id=p.id and r.draw_date=p.date;
do $$
begin
  if (select count(*) from plan) <> 617
     or (select count(*) from plan where before-'tiers' <> after-'tiers') <> 83
     or (select count(*) from plan where before->'tiers' <> after->'tiers') <> 614
     or (select count(*) from plan) <> (select count(*) from current_state)
     or exists(select from current_state where actual not in (before,after))
     or exists(select from current_state s join public.draw_result_tiers t on t.draw_result_id=s.result_id where t.currency <> 'PLN')
  then raise exception 'Zmieniły się dane lub brakuje rekordu. Powtórz porównanie.'; end if;
end $$;

\if :undo
create temp table changes as select * from current_state where actual <> before;
create temp table saved as
select b.* from draw_repair_private.backup b join changes c using(result_id) where batch=:'batch';
do $$
begin
  if (select count(*) from saved) <> (select count(*) from changes)
  then raise exception 'Brak kompletnej kopii'; end if;
end $$;
update public.draw_results r set main_numbers=o.main_numbers,special_numbers=o.special_numbers,
  raw_payload=o.raw_payload,source_ref=o.source_ref,source_type=o.source_type,synced_at=o.synced_at,updated_at=now()
from saved b, lateral jsonb_populate_record(null::public.draw_results,b.original) o
where r.id=b.result_id and r.raw_payload is distinct from o.raw_payload;
delete from public.draw_result_tiers t using saved b where t.draw_result_id=b.result_id;
insert into public.draw_result_tiers select t.* from saved b, lateral jsonb_populate_recordset(null::public.draw_result_tiers,b.tiers) t;
insert into public.draw_result_reviews select result_id,case when before-'tiers' <> after-'tiers' then 'identity' else 'tiers' end from changes
on conflict(result_id) do update set reason=excluded.reason;
delete from draw_repair_private.backup where batch=:'batch';
\else
create temp table changes as select * from current_state where actual <> after;
insert into draw_repair_private.backup select :'batch',result_id,original,tiers from changes;
update public.draw_results r set
 main_numbers=array(select jsonb_array_elements_text(c.after->'main')::integer),
 special_numbers=array(select jsonb_array_elements_text(c.after->'special')::integer),
 raw_payload=jsonb_build_object('provider','lotto.pl','source','draw-results/by-date-per-game',
   'game_type',c.after->>'type','result',c.result,'repair',:'batch'),
 source_ref='lotto.pl:'||(c.after->>'type'),source_type='api_sync',synced_at=now(),updated_at=now()
from changes c where r.id=c.result_id and c.before-'tiers' <> c.after-'tiers';
insert into public.draw_result_tiers as t (draw_result_id,tier_code,tier_label,winners_count,prize_amount,currency)
select c.result_id,x.key,'Stopień '||x.key,(x.value->>0)::bigint,(x.value->>1)::numeric,'PLN'
from changes c, lateral jsonb_each(c.after->'tiers') x
on conflict(draw_result_id,tier_code) do update set
  winners_count=excluded.winners_count,prize_amount=excluded.prize_amount
where (t.winners_count,t.prize_amount) is distinct from (excluded.winners_count,excluded.prize_amount);
delete from public.draw_result_reviews v using changes c where v.result_id=c.result_id;
\endif
select key,count(*) changed from changes group by key order by key;
select set_config('repair.undo', :'undo', true);
do $$
declare game uuid; snapshot uuid;
begin
  if exists(select from current_state where actual <> case when current_setting('repair.undo')::boolean then before else after end)
  then raise exception 'Niezgodność po zapisie'; end if;
  for game in select distinct game_id from changes loop
    snapshot := public.compute_draw_statistics(game);
    if exists (
      with expected as (
        select special,n,count(*) freq from public.draw_results r
          join public.draw_games g on g.id=r.game_id,
          lateral (
            select false special,unnest(r.main_numbers) n
            union all
            -- Lotto 5064 i 5186 mają historyczne dane spoza puli gry.
            -- RPC nie publikuje puli specjalnej dla Lotto. Nowy wyjątek ma zatrzymać korektę.
            select true,unnest(r.special_numbers)
            where g.special_numbers_count > 0 or g.key <> 'lotto'
              or (r.draw_system_id,r.special_numbers) not in ((5064,array[13]),(5186,array[28]))
              or not exists (
              select from public.draw_result_reviews where result_id=r.id and reason='historical'
            )
          ) v
          where r.game_id=game group by special,n
      ), observed as (
        select v.special, (x->>'number')::int n,(x->>'count')::bigint freq from public.draw_stats_snapshots s,
          lateral (values(false,s.frequency_main),(true,s.frequency_special)) v(special,counts),
          lateral jsonb_array_elements(v.counts) x where s.id=snapshot
      )
      select from expected full join observed using(special,n) where expected.freq is distinct from observed.freq
    ) then raise exception 'Niezgodne statystyki %',game; end if;
  end loop;
end $$;
