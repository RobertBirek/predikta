-- Disposable PostgreSQL only. Run via scripts/test-postgres.sh.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql as
$$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table auth.users(id uuid primary key, email text, created_at timestamptz);
create table auth.refresh_tokens(user_id text);
create table storage.objects(bucket_id text, name text, owner_id text, owner uuid);
create type app_role as enum ('user','admin','super_admin');
create table user_roles(user_id uuid references auth.users on delete cascade,role app_role);
create function has_role(uuid,app_role) returns boolean language sql as
$$ select exists(select from public.user_roles where user_id=$1 and role=$2) $$;
create function has_permission(uuid,text) returns boolean language sql as
$$ select public.has_role($1,'super_admin') or public.has_role($1,'admin') $$;
create function update_updated_at_column() returns trigger language plpgsql as
$$ begin return new; end $$;
create table permissions(id uuid default gen_random_uuid(),code text unique,name text,description text,category text);
create table role_permissions(role app_role,permission_id uuid,primary key(role,permission_id));
create table system_modules(key text unique,name text,description text,nav_section text,route_path text,is_enabled boolean,is_core boolean,sort_order int);
create table audit_logs(user_id uuid,action text,entity_type text,entity_id text,details jsonb,created_at timestamptz default now());
create table profiles(user_id uuid references auth.users on delete cascade,account_status text default 'active',deleted_at timestamptz);
create table groups(id uuid,name text);
create table user_groups(user_id uuid,group_id uuid);
create table notifications(user_id uuid,title text);
create table workspace_memberships(user_id uuid);
create table app_settings(key text,value jsonb);
create table api_keys(owner_user_id uuid references auth.users on delete cascade,key_hash text,created_by uuid);
create table support_tickets(user_id uuid,id uuid,assigned_to uuid);
create table support_messages(ticket_id uuid,is_internal boolean,author_id uuid,body text);
create table survey_responses(user_id uuid,id uuid);
create table survey_answers(response_id uuid);
create table user_draw_journal(user_id uuid references auth.users on delete cascade,notes text);
create table draw_results(raw_payload jsonb);
grant select on draw_results to authenticated;
insert into draw_results values ('{"imported_by":"user","file":"personal.csv","extra":1}'), ('{"file":"external"}');
do $$
declare t text;
begin
  foreach t in array array['generated_sets','user_draw_favorites','user_draw_transactions','draw_imports',
    'draw_ai_explanations','draw_user_subscriptions','legal_document_acceptances','registration_age_attestations',
    'announcement_dismissals','reviews','payment_checkout_sessions','payment_transactions','payment_subscriptions',
    'user_plan_entitlements'] loop
    execute format('create table %I(user_id uuid)',t);
  end loop;
end $$;
\ir ../../../supabase/migrations/20260609120000_compliance_module.sql
\ir ../../../supabase/migrations/20261216150000_account_privacy.sql
insert into auth.users(id) select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,3) i;
insert into profiles(user_id) select id from auth.users;
insert into user_roles select id,case when right(id::text,1)='3' then 'super_admin' else 'user' end::app_role from auth.users;
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
insert into user_draw_journal select auth.uid(),i::text from generate_series(1,1001) i;
insert into user_draw_journal values ('00000000-0000-0000-0000-000000000002','private');
insert into notifications values(auth.uid(),'message');
insert into auth.refresh_tokens values(auth.uid()::text);
insert into api_keys values(auth.uid(),'secret hash',null);
insert into support_tickets values(auth.uid(),auth.uid(),null);
insert into support_messages values(auth.uid(),true,null,'internal note');
insert into storage.objects values ('avatars',auth.uid()::text||'/avatar.webp',auth.uid()::text),
  ('avatars','00000000-0000-0000-0000-000000000002/avatar.webp',null);
set role authenticated;
do $$
declare payload jsonb := public.export_my_data();
begin
  assert exists(select from draw_results where raw_payload='{"extra":1}');
  assert exists(select from draw_results where raw_payload='{"file":"external"}');
  assert jsonb_array_length(payload->'user_draw_journal') = 1001;
  assert jsonb_array_length(payload->'avatars') = 1;
  assert payload::text !~ 'secret hash|internal note|private';
  assert public.request_account_erasure() = public.request_account_erasure();
end $$;
reset role;
do $$
declare
  target uuid := auth.uid();
  admin_id uuid := '00000000-0000-0000-0000-000000000003';
  request_id uuid := (select id from data_requests);
begin
  assert (select count(*)=1 from audit_logs where action='compliance.data_exported');
  assert not has_function_privilege('authenticated','public.process_account_erasure(uuid,uuid,boolean)','execute');
  assert not has_function_privilege('anon','public.export_my_data()','execute');
  assert not has_function_privilege('authenticated','public.anonymize_user(uuid)','execute');
  begin
    perform public.process_account_erasure(target,request_id,false);
    raise exception 'self approval';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.uid',admin_id::text,false);
  insert into user_roles values(target,'super_admin');
  begin
    perform public.process_account_erasure(admin_id,request_id,false);
    raise exception 'protected account';
  exception when insufficient_privilege then null;
  end;
  delete from user_roles where user_id=target and role='super_admin';
  begin
    perform set_data_request_status(request_id,'completed');
    raise exception 'manual completion';
  exception when check_violation then null;
  end;
  insert into storage.objects values ('branding','shared.webp',target::text);
  begin
    perform public.process_account_erasure(admin_id,request_id,false);
    raise exception 'shared file not flagged before destructive action';
  exception when check_violation then null;
  end;
  delete from storage.objects where bucket_id='branding';
  insert into storage.objects values ('backups','legacy.zip',null,target);
  begin
    perform public.process_account_erasure(admin_id,request_id,false);
    raise exception 'ignored legacy storage owner';
  exception when check_violation then null;
  end;
  delete from storage.objects where bucket_id='backups';
  perform public.process_account_erasure(admin_id,request_id,false);
  begin
    perform set_data_request_status(request_id,'rejected');
    raise exception 'request was rejected after starting removal';
  exception when check_violation then null;
  end;
  begin
    perform public.process_account_erasure(admin_id,request_id,true);
    raise exception 'ignored storage failure';
  exception when check_violation then null;
  end;
  assert (select status='processing' from data_requests where id=request_id);
  assert (select count(*)=1001 from user_draw_journal where user_id=target);
  delete from storage.objects;
  perform public.process_account_erasure(admin_id,request_id,true);
  assert not exists(select from auth.users where id=target);
  assert not exists(select from auth.refresh_tokens where user_id=target::text);
  assert not exists(select from notifications where user_id=target);
  assert (select count(*)=1 from user_draw_journal where notes='private');
  assert (select count(*)=1 from audit_logs where action='compliance.account_erased');
  perform set_config('test.uid',target::text,false);
  begin
    perform public.export_my_data();
    raise exception 'stale session';
  exception when insufficient_privilege then null;
  end;
end $$;
