begin;
set local plpgsql.check_asserts=on;
do $$ begin
  assert not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
                    and tablename in ('app_settings','webhooks','notifications')),
    'Realtime publishes private rows without session policy';
  assert (select count(*)=4 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
          and tablename in ('realtime_refresh','branding_settings','branding_themes','webhook_logs'));
  assert not has_table_privilege('anon','public.realtime_refresh','select');
  assert not has_table_privilege('authenticated','public.realtime_refresh','insert,update,delete,truncate,trigger');
end $$;

insert into auth.users(id,email) values
  ('00000000-0000-4000-8000-000000000221','admin@example.invalid'),
  ('00000000-0000-4000-8000-000000000222','user@example.invalid');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values
  ('00000000-0000-4000-8000-000000000221','super_admin') on conflict do nothing;
insert into public.registration_age_attestations(user_id) values
  ('00000000-0000-4000-8000-000000000221'),('00000000-0000-4000-8000-000000000222');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  select gen_random_uuid(),user_id,'totp','verified',now(),now() from public.registration_age_attestations;
insert into public.notifications(user_id,title,message)
  select user_id,'test','private' from public.registration_age_attestations;
insert into public.webhooks(id,name,url) values ('00000000-0000-4000-8000-000000000223','test','https://example.invalid');
insert into public.webhook_logs(webhook_id,event,attempt_number) values ('00000000-0000-4000-8000-000000000223','test',1);
insert into public.branding_themes(name) values ('private-test');
update public.app_settings set value='true' where key in ('mfa_enabled','mfa_enforced_for_all');

-- Realtime sprawdza widoczność w roli odbiorcy bez hooka PostgREST.
set local role authenticated;
set local request.jwt.claim.role='authenticated';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000221';
set local request.jwt.claims='{"aal":"aal1"}';
do $$ begin
  assert not exists(select from public.realtime_refresh);
  assert not exists(select from public.webhook_logs where event='test');
  assert not exists(select from public.branding_themes where name='private-test');
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  assert exists(select from public.webhook_logs where event='test');
  assert exists(select from public.branding_themes where name='private-test');
  assert exists(select from public.realtime_refresh where topic='webhooks');
  assert exists(select from public.realtime_refresh where topic='app_settings');
  assert (select count(*)=1 from public.realtime_refresh where topic='notifications');
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000222',true);
  assert (select count(*)=1 and bool_and(user_id=auth.uid() and topic='notifications') from public.realtime_refresh);
  assert not exists(select from public.webhook_logs);
  update public.notifications set is_read=true where user_id=auth.uid();
  assert found;
  assert (select count(*)=1 from public.realtime_refresh);
  -- Nieprawidłowa sesja ma nie otrzymać zdarzenia. Wyjątek przerwałby
  -- sprawdzanie pozostałych subskrypcji Realtime w tym samym wywołaniu.
  perform set_config('request.jwt.claims','{}',true);
  assert not exists(select from public.realtime_refresh);
end $$;
reset role;
delete from auth.users where id='00000000-0000-4000-8000-000000000222';
do $$ begin
  assert not exists(select from public.realtime_refresh where user_id='00000000-0000-4000-8000-000000000222');
end $$;
rollback;
