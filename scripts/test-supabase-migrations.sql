-- Run only through test-supabase-migrations.sh on an empty Supabase instance.
set plpgsql.check_asserts = on;
begin;
set local role service_role;
do $$
declare
  game uuid;
  snapshot public.draw_stats_snapshots;
  sid uuid;
begin
  select game_id into strict game from public.draw_results where dedupe_key='test-legacy';
  assert (select raw_payload='{"keep":1}' from public.draw_results where dedupe_key='test-legacy');
  assert not has_function_privilege('authenticated','public.compute_draw_statistics(uuid,text)','execute');
  assert not has_function_privilege('anon','public.compute_draw_statistics(uuid,text)','execute');
  assert not has_function_privilege('authenticated','public.check_draw_schedule_gaps(timestamptz)','execute');
  assert not has_table_privilege('authenticated','public.draw_frequency_state','select');
  delete from public.draw_results where game_id=game;
  perform public.compute_draw_statistics(game);
  insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
  values (game,1,'2026-01-01','{1,2,3}','test-a'),(game,2,'2026-01-02','{2,3,4}','test-b');
  assert not has_table_privilege('service_role','public.draw_frequency_state','select');
  sid := public.compute_draw_statistics(game);
  select * into strict snapshot from public.draw_stats_snapshots where id=sid;
  assert snapshot.total_draws=2 and snapshot.frequency_main->0='{"number":2,"count":2}'::jsonb;
  assert public.check_draw_schedule_gaps('2026-01-03') @>
    jsonb_build_array(jsonb_build_object('game_id',game,'schedule_count',null));
  update public.draw_results set main_numbers='{4,5,6}' where dedupe_key='test-a';
  delete from public.draw_results where dedupe_key='test-b';
  sid := public.compute_draw_statistics(game);
  select * into strict snapshot from public.draw_stats_snapshots where id=sid;
  assert snapshot.total_draws=1 and snapshot.frequency_main->0='{"number":4,"count":1}'::jsonb;
end $$;
reset role;
do $$
begin
  assert (select total_draws=1 from public.draw_frequency_state
          where game_id=(select game_id from public.draw_results where dedupe_key='test-a'));
end $$;
rollback;
\echo Statistics OK

begin;
insert into auth.users(id,email)
select ('00000000-0000-0000-0000-00000000000'||i)::uuid, 'test'||i||'@example.invalid'
from generate_series(1,3) i;
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role)
values ('00000000-0000-0000-0000-000000000001','super_admin') on conflict do nothing;
set local request.jwt.claim.role='authenticated';
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
insert into public.user_draw_journal(user_id,game_id,title,main_numbers)
select case when i=0 then '00000000-0000-0000-0000-000000000003'::uuid else auth.uid() end,
  (select id from public.draw_games where key='lotto'),case when i=0 then 'other-owner' else 'mine' end,'{1,2,3,4,5,6}'
from generate_series(0,1001) i;
savepoint check_wallet;
update public.user_draw_journal set status='played',cost=3;
set local role authenticated;
do $$
declare
  game uuid;
  ticket uuid;
begin
  assert public.draw_wallet_summary() @> '{"totalCosts":3003,"playedCount":1001,"balance":-3003}';
  update public.user_draw_journal set status='draft' where id=(select id from public.user_draw_journal limit 1);
  assert public.draw_wallet_summary() @> '{"totalCosts":3000}';
  delete from public.user_draw_journal where id=(select id from public.user_draw_journal where status='played' limit 1);
  assert public.draw_wallet_summary() @> '{"totalCosts":2997}';
  assert not has_function_privilege('anon','public.draw_wallet_summary()','execute');
  select id into game from public.draw_games where main_numbers_count=6 and special_numbers_count=0 limit 1;
  if game is null then raise exception 'Brak gry testowej'; end if;
  begin
    insert into public.user_draw_favorites(user_id,game_id,main_numbers) values(auth.uid(),game,'{1,2,3}');
    raise exception 'Zapisano niepełny zestaw';
  exception when check_violation then null; end;
  insert into public.user_draw_favorites(user_id,game_id,main_numbers) values(auth.uid(),game,'{1,2,3,4,5,6}') returning id into ticket;
  perform set_config('test.ticket',ticket::text,true);
end $$;
reset role;
delete from public.draw_results where game_id=(select game_id from public.user_draw_favorites where id=current_setting('test.ticket')::uuid);
insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
select game_id,i,'2026-01-01'::date+i,case when i=1 then '{1,2,3,4,5,6}'::int[] else '{7,8,9,10,11,12}'::int[] end,'wallet-test-'||i
from public.user_draw_favorites,generate_series(1,1001) i where id=current_setting('test.ticket')::uuid;
set local role authenticated;
do $$
begin
  assert public.check_draw_set(current_setting('test.ticket')::uuid,true) @> '{"total":1001,"counts":{"6+0":1,"0+0":1000}}';
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
  assert public.check_draw_set(current_setting('test.ticket')::uuid,true) is null;
  assert public.draw_wallet_summary() @> '{"totalCosts":3}';
end $$;
rollback to check_wallet;
\echo Wallet and tickets OK
insert into auth.refresh_tokens(user_id,token) values(auth.uid()::text,'synthetic');
set local role authenticated;
do $$
declare payload jsonb := public.export_my_data();
begin
  assert (select count(*)=1001 from public.user_draw_journal);
  assert jsonb_array_length(payload->'user_draw_journal')=1001 and payload::text !~ 'other-owner';
  assert not has_function_privilege('anon','public.export_my_data()','execute');
  assert not has_function_privilege('authenticated','public.process_account_erasure(uuid,uuid,boolean)','execute');
  assert public.request_account_erasure()=public.request_account_erasure();
end $$;
reset role;
\echo Export and request OK
select id as rid from public.data_requests where user_id=auth.uid() and type='erasure' \gset
set local request.jwt.claim.role='service_role';
set local request.jwt.claim.sub='';
set local role service_role;
select public.process_account_erasure('00000000-0000-0000-0000-000000000001',:'rid',false);
savepoint with_avatar;
reset role;
insert into storage.objects(bucket_id,name)
values ('avatars','00000000-0000-0000-0000-000000000002/avatar.webp');
set local role service_role;
do $$
declare
  rid uuid := (select id from public.data_requests where type='erasure');
begin
  begin
    perform public.process_account_erasure('00000000-0000-0000-0000-000000000001',rid,true);
    raise exception 'Finalized with avatar still present';
  exception when check_violation then null;
  end;
  assert (select status='processing' from public.data_requests where id=rid);
end $$;
rollback to with_avatar;
select public.process_account_erasure('00000000-0000-0000-0000-000000000001',:'rid',true);
reset role;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$
begin
  assert not exists(select from auth.users where id=auth.uid());
  assert not exists(select from auth.refresh_tokens where user_id=auth.uid()::text);
  assert not exists(select from public.user_draw_journal where user_id=auth.uid());
  assert (select count(*)=1 from public.user_draw_journal where title='other-owner');
  assert (select count(*)=1 from public.audit_logs where action='compliance.account_erased');
end $$;
rollback;
\echo Erasure OK

begin;
do $$
declare game uuid; name text;
begin
  foreach name in array array['admin_notifications','webhook_automations','webhook_automation_logs','payment_providers','payment_plans','payment_transactions','user_plan_entitlements','api_keys'] loop
    assert not has_table_privilege('anon','public.'||name,'select');
    assert has_table_privilege('service_role','public.'||name,'select');
  end loop;
  select id into strict game from public.draw_games where key='lotto';
  insert into public.draw_sync_jobs(game_id,job_type,status,created_at)
  values (game,'night','completed','2026-12-14'),(game,'night','failed','2026-12-15');
  insert into public.draw_sync_jobs(game_id,job_type,status) select game,'fast','completed' from generate_series(1,100);
  assert public.draw_sync_health()->'by_game' @> '[{"attempt":{"job_type":"night","status":"failed"},"success":{"status":"completed"}}]';
  insert into public.draw_calendar_exceptions values('lotto','2026-12-10','22:00',false),('lotto','2026-12-10','22:30',true);
  insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
    values(game,99999999,'2026-12-10 21:30Z','{1,2,3,4,5,6}','schedule-test');
  assert public.check_draw_schedule_gaps('2026-12-12 21:05Z') @> jsonb_build_array(jsonb_build_object('game_id',game,'schedule_count',2,'missing_draws',1));
end $$;
rollback;
\echo Calendar and permissions OK

-- Parallel requests share one budget across models and settle exactly once.
begin;
insert into public.ai_providers(id,name,provider_type,default_currency)
values('00000000-0000-4000-8000-000000000099','AI budget test','openai_compatible','PLN');
insert into public.ai_provider_budgets(provider_id,period,budget_amount_pln,hard_limit_enabled)
values('00000000-0000-4000-8000-000000000099','monthly',1,true);
insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,currency)
select '00000000-0000-4000-8000-000000000099',m,u,v,'PLN' from (values('a'),('b')) models(m)
cross join (values('input_token',100),('cached_input_token',10),('output_token',200)) price(u,v);
set local role service_role;
do $$
declare pid uuid:='00000000-0000-4000-8000-000000000099'; attempt uuid; usage uuid;
begin
 assert not has_function_privilege('authenticated','public.reserve_ai_attempt(uuid,text,text,text,int,int)','execute');
 attempt:=(reserve_ai_attempt(pid,'a','seo',null,2000,2000)->>'id')::uuid;
 assert attempt is not null;
 assert reserve_ai_attempt(pid,'b','seo',null,2000,2000)->>'error'='quota_exceeded';
 usage:=finish_ai_attempt(attempt,'chat','ok',1000,500,500);
 assert usage=finish_ai_attempt(attempt,'chat','ok',1000,500,500);
 assert (select cost_pln=0.155 and cached_input_tokens=500 from ai_model_usage where id=usage);
 assert reserve_ai_attempt(pid,'b','seo','error',2000,2000) ? 'id';
 assert reserve_ai_attempt(pid,'c','seo',null,2000,2000)->>'error'='pricing_missing';
 assert jsonb_array_length(ai_activity(null,null)->'events')>0;
end $$;
rollback;

begin;
set local role service_role;
do $$
declare game uuid:=(select id from draw_games where key='lotto'); stamp timestamptz;
begin
 assert not has_table_privilege('authenticated','public.draw_lab_rounds','insert');
 assert not has_function_privilege('anon','public.advance_draw_lab(uuid,timestamptz,jsonb)','execute');
 insert into draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
 values(game,900000005,now()-interval '2 hours','{1,2,3,4,5,6}','lab-start');
 assert advance_draw_lab(game,now()-interval '2 hours','{"Pro":[1,2,3,4,5,6]}')='started';
 assert advance_draw_lab(game,now()-interval '2 hours','{}')='waiting';
 update draw_lab_rounds set saved_at=now()-interval '1 hour' where game_id=game returning saved_at into stamp;
 insert into draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key) values
 (game,900000006,stamp,'{1,2,3,4,5,6}','lab-equal'),
 (game,900000007,stamp+interval '1 minute','{1,2,3,4,5,6}','lab-first'),
 (game,900000008,stamp+interval '2 minutes','{1,2,3,4,5,6}','lab-last');
 assert advance_draw_lab(game,stamp+interval '2 minutes','{}')='settled';
 assert (select count(*)=1 from draw_lab_rounds where game_id=game and result_id is null);
 assert (select d.dedupe_key='lab-first' and r.picks?'Pro' from draw_lab_rounds r join draw_results d on d.id=r.result_id where r.game_id=game);
end $$;
rollback;

begin;
insert into draw_sync_jobs(job_type,status,started_at,heartbeat_at) values
 ('results_sync','running',now()-interval '1 hour',null),
 ('prizes_sync','running',now()-interval '4 hours',now()),
 ('jackpots_sync','running',now()-interval '10 minutes',null);
set local role service_role;
do $$
declare game uuid:=(select id from draw_games where key='lotto'); rid uuid; today date:=(now() at time zone 'Europe/Warsaw')::date;
begin
 assert not has_function_privilege('authenticated','public.check_draw_workers(uuid[])','execute');
 assert not has_table_privilege('anon','public.draw_lab_reports','select');
 assert check_draw_workers(array(select id from draw_sync_jobs where job_type='jackpots_sync'))=1;
 assert check_draw_workers('{}')=0;
 assert (select count(*)=2 from draw_sync_jobs where status='running');
 insert into draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
 values(game,900000009,now(),'{1,2,3,4,5,6}','lab-report') returning id into rid;
 insert into draw_lab_rounds(game_id,trained_until,saved_at,picks,result_id)
 values(game,now()-interval '2 hours',now()-interval '1 hour','{"Pro":[1,2,3,7,8,9]}',rid);
 perform refresh_draw_lab_reports();
 perform refresh_draw_lab_reports();
 assert (select count(*)=2 from draw_lab_reports where today between starts and ends and
   games @> '[{"rounds":1,"strategies":[{"name":"Pro","hits":3,"checks":1}]}]');
 assert (select count(*)=4 from draw_lab_reports);
 assert (select bool_and(extract(isodow from starts)=1 and ends=starts+6) from draw_lab_reports where period='week');
end $$;
rollback;

begin;
set local role service_role;
do $$
begin
 assert not has_function_privilege('authenticated','public.claim_draw_analysis()','execute');
 assert not has_table_privilege('anon','public.draw_lab_analysis','select');
 assert reserve_lab_attempt(gen_random_uuid(),'x','x',null,10,10)->>'error'='quota_exceeded';
 assert claim_draw_analysis() is null;
 update draw_lab_reports set games=jsonb_build_array(jsonb_build_object('id',(select id from draw_games limit 1),'rounds',1,'strategies','[]'::jsonb))
 where period='day' and starts=(now() at time zone 'Europe/Warsaw')::date-1;
 if (now() at time zone 'Europe/Warsaw')::time>=time '00:15' then
 assert claim_draw_analysis() is not null;
 assert claim_draw_analysis() is null;
 update draw_lab_analysis set started_at=now()-interval '11 minutes';
 assert claim_draw_analysis() is null;
 assert (select status='failed' from draw_lab_analysis limit 1);
 end if;
end $$;
rollback;
