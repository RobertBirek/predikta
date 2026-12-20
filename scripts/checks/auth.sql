begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000001','admin@example.org');
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000002','user@example.org');
insert into auth.users(id,email,raw_app_meta_data) values ('00000000-0000-0000-0000-000000000003','oauth@example.org','{"provider":"google"}');
insert into public.registration_age_attestations(user_id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values('00000000-0000-0000-0000-000000000001','super_admin') on conflict do nothing;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values (gen_random_uuid(),'00000000-0000-0000-0000-000000000001','totp','verified',now(),now());
set local request.jwt.claim.role='authenticated';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
set local request.jwt.claims='{"aal":"aal1"}';
do $$
declare attempt text; before_count int;
begin
  assert not has_function_privilege('anon','public.set_mfa_setting(text,boolean)','execute');
  assert public.set_mfa_setting('mfa_enforced_for_all',true) @> '{"enabled":true,"all":true}';
  select count(*) into before_count from public.audit_logs;
  foreach attempt in array array['mfa_enabled','mfa_enforced_for_all'] loop
    begin
      perform public.set_mfa_setting(attempt,false);
      raise exception 'AAL1 lowered MFA: %',attempt;
    exception when insufficient_privilege then null;
    end;
  end loop;
  assert (select count(*)=before_count from public.audit_logs);
  assert (select count(*)=2 from public.app_settings where key in ('mfa_enabled','mfa_enforced_for_all') and value='true');
  assert not has_function_privilege('anon','public.get_session_policy()','execute');
  assert public.get_session_policy()='{"enabled":true,"required":true,"verified":false,"age_required":false}'::jsonb;
  -- Storage używa sesji Postgresa bez hooka PostgREST.
  begin
    insert into storage.objects(bucket_id,name) values ('avatars',auth.uid()::text||'/guard-test.png');
    raise exception 'AAL1 uploaded avatar despite mandatory MFA';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  assert public.get_session_policy() @> '{"verified":true}';
  insert into storage.objects(bucket_id,name) values ('avatars',auth.uid()::text||'/guard-test.png');
  assert found;
  assert public.set_mfa_setting('mfa_enabled',false) = '{"enabled":false,"admins":false,"all":false}'::jsonb;
  assert exists(select from public.audit_logs where user_id=auth.uid() and entity_id='mfa_enabled');
  assert public.set_mfa_setting('mfa_enforced_for_admins',true) @> '{"admins":true}';
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform public.set_mfa_setting('mfa_enforced_for_admins',false);
    raise exception 'AAL1 lowered administrator MFA';
  exception when insufficient_privilege then null;
  end;
  assert public.get_session_policy() @> '{"required":true,"verified":false}';
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.set_mfa_setting('mfa_enforced_for_admins',false);
    raise exception 'missing AAL lowered policy';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object(
    'iss','supabase','aud','authenticated','role','authenticated','sub',auth.uid(),
    'iat',floor(extract(epoch from now())),'exp',floor(extract(epoch from now()))+300)::text,true);
  perform set_config('request.path','/profiles',true);
  perform set_config('request.method','GET',true);
  begin
    perform public.enforce_session_policy();
    raise exception 'missing AAL accepted for profiles';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  insert into public.app_settings(key,value) values ('auth_guard_test','false');
  foreach attempt in array array[
    'insert into public.app_settings(key,value) values(''mfa_enabled'',''false'') on conflict do nothing',
    'update public.app_settings set value=''false'' where key=''mfa_enforced_for_admins''',
    'update public.app_settings set key=''other_key'' where key=''mfa_enabled''',
    'update public.app_settings set key=''mfa_enabled'' where key=''auth_guard_test''',
    'delete from public.app_settings where key=''mfa_enforced_for_all''',
    'truncate table public.app_settings'
  ] loop
    begin
      execute attempt;
      raise exception 'direct MFA write: %',attempt;
    exception when insufficient_privilege then null;
    end;
  end loop;
  assert (select count(*)=5 and bool_and(polroles=array['authenticated'::regrole::oid])
          from pg_policy where polrelid='public.app_settings'::regclass),'restore policy contract';
  assert not has_table_privilege('anon','public.app_settings','trigger,truncate');
  assert not has_table_privilege('authenticated','public.app_settings','trigger,truncate');
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  assert public.set_mfa_setting('mfa_enforced_for_admins',false) @> '{"admins":false}';
  assert public.set_mfa_setting('mfa_enforced_for_admins',true) @> '{"admins":true}';
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  assert not exists(select from public.app_settings where key like 'mfa_%');
  assert public.get_session_policy()='{"enabled":true,"required":false,"verified":false,"age_required":false}'::jsonb;
  begin
    perform public.set_mfa_setting('mfa_enabled',true);
    raise exception 'missing permission gate';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
  assert public.get_session_policy() @> '{"age_required":true}';
  begin
    perform public.enforce_session_policy();
    raise exception 'OAuth before age confirmation';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    insert into public.app_settings(key,value) values ('mfa_enabled','false') on conflict do nothing;
    raise exception 'anonymous MFA write';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into public.registration_age_attestations(user_id) values ('00000000-0000-0000-0000-000000000003');
set local role authenticated;
select public.enforce_session_policy();
reset role;
delete from public.app_settings where key='mfa_enforced_for_all';
set local role authenticated;
do $$ begin
  begin
    perform public.get_session_policy();
    raise exception 'missing policy treated as disabled';
  exception when check_violation then null;
  end;
end $$;
rollback;
