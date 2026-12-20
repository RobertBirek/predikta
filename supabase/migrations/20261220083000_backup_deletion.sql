-- Keep the catalog entry as the durable retry record until unlink and audit succeed.
alter table public.backup_catalog
  add column deletion_token uuid,
  add column deletion_lease_until timestamptz,
  add constraint pending_backup_not_default check (deletion_token is null or not is_default_template);

create function public.claim_backup_deletion(p_id uuid,p_path text,p_source text,p_checksum text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare token uuid;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  update public.backup_catalog b set deletion_token=gen_random_uuid(),
    deletion_lease_until=clock_timestamp()+interval '10 minutes'
    where id=p_id and storage_path=p_path and source_kind=p_source and not is_default_template
    and checksum_sha256 is not distinct from p_checksum
    and (deletion_lease_until is null or deletion_lease_until<=clock_timestamp())
    and not exists(select from public.backup_catalog other where other.id<>b.id and other.storage_path=p_path)
    returning deletion_token into token;
  return token;
end $$;

create function public.finish_backup_deletion(
  p_id uuid,p_token uuid,p_outcome text,p_actor uuid,p_scheduled boolean,p_ip inet,p_user_agent text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare key_name text;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if p_outcome='failed' then
    update public.backup_catalog set deletion_lease_until=null
      where id=p_id and deletion_token=p_token returning backup_key into strict key_name;
  elsif p_outcome in ('deleted','missing') then
    delete from public.backup_catalog where id=p_id and deletion_token=p_token and not is_default_template
      returning backup_key into strict key_name;
  else
    raise invalid_parameter_value;
  end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details,ip_address)
    values(p_actor,case when p_outcome='failed' then 'backup.delete_failed' else 'backup.deleted' end,
      'backup',p_id::text,jsonb_build_object('backup_key',key_name,'scheduled',p_scheduled,
        'outcome',p_outcome,'user_agent',p_user_agent),p_ip);
  return true;
end $$;
revoke all on function public.claim_backup_deletion(uuid,text,text,text),
  public.finish_backup_deletion(uuid,uuid,text,uuid,boolean,inet,text) from public,anon,authenticated;
grant execute on function public.claim_backup_deletion(uuid,text,text,text),
  public.finish_backup_deletion(uuid,uuid,text,uuid,boolean,inet,text) to service_role;
