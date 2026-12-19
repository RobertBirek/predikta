-- Import z maja i czerwca 2008. Zachowujemy wynik i wszelkie istniejące zgłoszenia.
insert into public.draw_result_reviews (result_id,reason)
select r.id,'historical'
from public.draw_games g join public.draw_results r on r.game_id=g.id
where g.key='keno' and (r.draw_system_id between 25 and 36 or r.draw_system_id=2354)
  and r.draw_date >= '2008-05-26 00:00Z' and r.draw_date < '2008-06-09 00:00Z'
  and cardinality(r.main_numbers)=19
on conflict (result_id) do nothing;
