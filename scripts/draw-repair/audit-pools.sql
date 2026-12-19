begin read only;
set local max_parallel_workers_per_gather=0;
set local statement_timeout='180s';
select g.key, count(*) as total,
 count(*) filter(where cardinality(main_numbers)<>case when key='keno' then 20 else main_numbers_count end) as wrong_size,
 count(*) filter(where 1>any(main_numbers) or (case when key='mini_lotto' and draw_date<'1979-01-01 00:00 Europe/Warsaw' then 49 else main_numbers_max end)<any(main_numbers)) as outside,
 count(*) filter(where cardinality(main_numbers)<>(select count(distinct n) from unnest(main_numbers)n)) as duplicates
from draw_results r join draw_games g on g.id=r.game_id group by 1;
commit;
