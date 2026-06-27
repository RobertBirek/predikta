begin;

alter table public.draw_games add column if not exists main_numbers_count_min integer;

update public.draw_games
set main_numbers_count_min = 1, rules_summary = 'Wybierz od 1 do 10 liczb z zakresu 1–80, maszyna losuje 20'
where key = 'multi_multi';

commit;
