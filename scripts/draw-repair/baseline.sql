begin read only;
set local statement_timeout='12s';
set local lock_timeout='500ms';
set local timezone='UTC';
select jsonb_build_object(
  'key',g.key,'id',r.draw_system_id,'date',r.draw_date,
  'main',r.main_numbers,'special',r.special_numbers,'type',r.raw_payload#>>'{result,gameType}',
  'tiers',(select coalesce(jsonb_object_agg(tier_code,jsonb_build_array(winners_count,prize_amount)),'{}')
           from public.draw_result_tiers where draw_result_id=r.id))
from public.draw_games g join public.draw_results r on r.game_id=g.id
where g.key in ('lotto','lotto_plus','ekstra_pensja','ekstra_premia')
  and r.draw_date >= '2026-05-14 00:00Z' and r.draw_date < '2026-12-17 00:00Z'
order by g.key,r.draw_system_id;
rollback;
