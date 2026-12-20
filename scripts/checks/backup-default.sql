begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000101','admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000102','user@example.invalid');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values
 ('00000000-0000-4000-8000-000000000101','super_admin') on conflict do nothing;
insert into public.backup_catalog(id,backup_key,label,storage_path,source_kind,app_version,db_schema_version,is_default_template)
values ('00000000-0000-4000-8000-000000000201','first','A','a','runtime','1','db',true),
       ('00000000-0000-4000-8000-000000000202','second','B','b','runtime','1','db',false),
       ('00000000-0000-4000-8000-000000000203','other','C','c','runtime','2','db',true);
create function pg_temp.fail_audit() returns trigger language plpgsql as $$
begin
  if new.action='backup.default_set' then raise check_violation using message='test audit unavailable'; end if;
  return new;
end $$;
create trigger fail_backup_audit before insert on public.audit_logs for each row execute function pg_temp.fail_audit();
set local role service_role;
do $$
declare
  actor uuid:='00000000-0000-4000-8000-000000000101';
  target uuid:='00000000-0000-4000-8000-000000000202';
begin
  assert not has_table_privilege('authenticated','public.backup_catalog','update,delete,insert,truncate');
  assert not has_function_privilege('authenticated','public.set_default_backup_template(uuid,text,text,uuid,inet,text)','execute');
  assert not has_function_privilege('anon','public.set_default_backup_template(uuid,text,text,uuid,inet,text)','execute');
  begin
    perform public.set_default_backup_template(target,'1','db',actor,null,null);
    raise exception 'ignored audit failure';
  exception when check_violation then assert sqlerrm='test audit unavailable';
  end;
  assert (select is_default_template from public.backup_catalog where backup_key='first'),'previous default lost';
  assert not (select is_default_template from public.backup_catalog where backup_key='second');
  begin
    perform public.set_default_backup_template(target,'2','db',actor,null,null);
    raise exception 'version mismatch accepted';
  exception when no_data_found then null;
  end;
  begin
    perform public.set_default_backup_template(target,'1','db','00000000-0000-4000-8000-000000000102',null,null);
    raise exception 'invalid actor';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
drop trigger fail_backup_audit on public.audit_logs;
set local role service_role;
do $$
declare
  actor uuid:='00000000-0000-4000-8000-000000000101';
  target uuid:='00000000-0000-4000-8000-000000000202';
begin
  assert public.set_default_backup_template(target,'1','db',actor,'192.0.2.1','fixture') @> '{"is_default_template":true}';
  assert (select array_agg(backup_key order by backup_key)=array['other','second']
          from public.backup_catalog where is_default_template);
  assert (select count(*)=1 from public.audit_logs where user_id=actor and action='backup.default_set' and entity_id=target::text
          and ip_address='192.0.2.1' and details->>'user_agent'='fixture');
  begin
    delete from public.backup_catalog where id=target;
    raise exception 'deleted default';
  exception when check_violation then null;
  end;
  delete from public.backup_catalog where backup_key='first';
  assert found;
end $$;
rollback;
