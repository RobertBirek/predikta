begin;
set local plpgsql.check_asserts=on;
set local request.jwt.claim.role='service_role';
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000101','admin@example.invalid');
insert into public.user_roles(user_id,role) values ('00000000-0000-4000-8000-000000000101','super_admin') on conflict do nothing;
set local role service_role;
do $$
declare
  actor uuid:='00000000-0000-4000-8000-000000000101';
  target uuid:=gen_random_uuid(); token uuid; retry uuid;
begin
  insert into public.backup_catalog(id,backup_key,label,storage_path,source_kind,app_version,db_schema_version)
    values(target,'tmp','A','a','runtime','1','db');
  assert not has_function_privilege('authenticated','public.claim_backup_deletion(uuid,text,text,text)','execute');
  assert public.claim_backup_deletion(target,'wrong','runtime',null) is null;
  token:=public.claim_backup_deletion(target,'a','runtime',null);
  assert token is not null;
  assert public.claim_backup_deletion(target,'a','runtime',null) is null;
  begin
    perform public.set_default_backup_template(target,'1','db',actor,null,null);
    raise exception 'default accepted while pending';
  exception when check_violation then null;
  end;
  assert public.finish_backup_deletion(target,token,'failed',actor,false,null,null);
  assert exists(select from public.backup_catalog where id=target and deletion_token=token);
  retry:=public.claim_backup_deletion(target,'a','runtime',null);
  assert retry<>token;
  update public.backup_catalog set deletion_lease_until=now()-interval '1 minute' where id=target;
  token:=public.claim_backup_deletion(target,'a','runtime',null);
  assert token<>retry;
  begin
    perform public.finish_backup_deletion(target,retry,'deleted',actor,false,null,null);
    raise exception 'stale token';
  exception when no_data_found then null;
  end;
  assert public.finish_backup_deletion(target,token,'missing',actor,false,null,null);
  assert not exists(select from public.backup_catalog where id=target);
  assert (select count(*)=1 from public.audit_logs where entity_id=target::text and action='backup.deleted');
  assert (select count(*)=1 from public.audit_logs where entity_id=target::text and action='backup.delete_failed');
end $$;
rollback;
