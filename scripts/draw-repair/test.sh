# Uruchamiany wyłącznie w jednorazowym kontenerze test-supabase-migrations.sh.
fixture=$1
sha=$(sha256sum < "$fixture" | cut -d' ' -f1)
repair_test_psql() {
  docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1
}
{
  bash scripts/draw-repair/run.sh "$fixture" | sed '/^set local lock_timeout/,$d'
  cat <<'SQL'
insert into public.draw_games(key,name,main_numbers_count,main_numbers_max,special_numbers_count,special_numbers_min,special_numbers_max)
values ('lotto','Lotto',6,49,0,null,null),('lotto_plus','Lotto Plus',6,49,0,null,null),
('ekstra_pensja','Ekstra Pensja',5,35,1,1,4),('ekstra_premia','Ekstra Premia',5,35,1,1,4)
on conflict(key) do nothing;
insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,special_numbers,raw_payload,dedupe_key)
select g.id,p.id,p.date,array(select jsonb_array_elements_text(before->'main')::int),
 array(select jsonb_array_elements_text(before->'special')::int),jsonb_build_object('result',jsonb_build_object('gameType',before->'type')),p.key||p.id
from plan p join public.draw_games g using(key);
insert into public.draw_result_tiers(draw_result_id,tier_code,tier_label,winners_count,prize_amount)
select r.id,x.key,x.key,(x.value->>0)::bigint,(x.value->>1)::numeric
from plan p join public.draw_results r on r.dedupe_key=p.key||p.id, lateral jsonb_each(p.before->'tiers') x;
insert into public.draw_result_reviews(result_id,reason)
select r.id,case when p.before-'tiers' <> p.after-'tiers' then 'identity' else 'tiers' end
from plan p join public.draw_results r on r.dedupe_key=p.key||p.id;
with anomaly as (
  insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,special_numbers,raw_payload,dedupe_key)
  select id,5064,'2011-10-01 20:15Z','{79,3,38,33,39,15}','{13}','{}','historical-lotto'
  from public.draw_games where key='lotto' returning id
)
insert into public.draw_result_reviews(result_id,reason) select id,'historical' from anomaly;
commit;
SQL
} | repair_test_psql
# Niezgodny numer przed korektą musi zatrzymać wykonanie.
if { bash scripts/draw-repair/run.sh "$fixture" | sed "/^set local lock_timeout/i update plan set before='{}' where id=7352;"; } | repair_test_psql >/dev/null 2>&1; then
  echo "Nie wykryto zmiany danych!" >&2
  exit 1
fi
# Bez oznaczenia historycznego nie wolno pominąć nieoczekiwanej puli.
if bash scripts/draw-repair/run.sh "$fixture" | sed "/^set local lock_timeout/i delete from public.draw_result_reviews where reason='historical';" | repair_test_psql >/dev/null 2>&1; then
  echo "Nie wykryto nieoznaczonej puli specjalnej!" >&2
  exit 1
fi
for mode in preview apply apply undo apply; do
  echo "Test $mode"
  bash scripts/draw-repair/run.sh "$fixture" "$mode" "$sha" | repair_test_psql
  if [[ $mode == apply ]]; then remaining=0; else remaining=617; fi
  repair_test_psql <<SQL
do \$\$
begin
  if (select count(*) from public.draw_result_reviews v join public.draw_results r on r.id=v.result_id
      join public.draw_games g on g.id=r.game_id where r.dedupe_key=g.key||r.draw_system_id) <> $remaining
  then raise exception 'Niezgodna liczba wpisów do weryfikacji'; end if;
end \$\$;
SQL
done
