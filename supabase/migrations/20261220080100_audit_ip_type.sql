-- Zachowaj kontrakt REST (text), zapisując adres we właściwym typie.
create or replace function public.log_audit_event_as(
  _actor_id uuid, _action text, _entity_type text default null,
  _entity_id text default null, _details jsonb default '{}', _ip_address text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare logged uuid;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if _actor_id is null or nullif(btrim(_action),'') is null then raise invalid_parameter_value; end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details,ip_address)
  values(_actor_id,_action,_entity_type,_entity_id,coalesce(_details,'{}'),nullif(btrim(_ip_address),'')::inet)
  returning id into logged;
  return logged;
end $$;
revoke all on function public.log_audit_event_as(uuid,text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.log_audit_event_as(uuid,text,text,text,jsonb,text) to service_role;
