-- Katalog zmienia wyłącznie backend. Zapis administracyjny z przeglądarki
-- omijałby weryfikację wersji, blokadę i audyt.
drop policy "Admins can manage backup catalog" on public.backup_catalog;
revoke insert,update,delete,truncate,trigger on public.backup_catalog from public,anon,authenticated;

create function public.protect_default_backup() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.is_default_template then raise check_violation using message='Default backup is protected'; end if;
  return old;
end $$;
revoke all on function public.protect_default_backup() from public,anon,authenticated;
create trigger protect_default_backup before delete on public.backup_catalog
for each row execute function public.protect_default_backup();

create function public.set_default_backup_template(
  p_backup_id uuid,p_app_version text,p_db_schema_version text,p_actor uuid,p_ip inet,p_user_agent text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare target public.backup_catalog%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array('backup.default',p_app_version,p_db_schema_version)::text,0));
  if public.has_role(p_actor,'super_admin') is not true or not exists(
    select from public.profiles where user_id=p_actor and account_status='active' and deleted_at is null
  ) then raise insufficient_privilege; end if;

  -- DELETE z warunkiem is_default_template=false albo wygra przed blokadą
  -- (STRICT przerwie zmianę), albo po oczekiwaniu sprawdzi już nową wartość.
  select * into strict target from public.backup_catalog
    where id=p_backup_id and app_version=p_app_version and db_schema_version=p_db_schema_version
    for update;
  if not target.is_default_template then
    update public.backup_catalog set is_default_template=false
      where app_version=p_app_version and db_schema_version=p_db_schema_version and is_default_template;
    update public.backup_catalog set is_default_template=true where id=p_backup_id returning * into strict target;
  end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details,ip_address)
  values(p_actor,'backup.default_set','backup',target.id::text,
    jsonb_build_object('backup_key',target.backup_key,'app_version',target.app_version,
      'db_schema_version',target.db_schema_version,'user_agent',p_user_agent),p_ip);
  return to_jsonb(target);
end $$;
revoke all on function public.set_default_backup_template(uuid,text,text,uuid,inet,text) from public,anon,authenticated;
grant execute on function public.set_default_backup_template(uuid,text,text,uuid,inet,text) to service_role;
