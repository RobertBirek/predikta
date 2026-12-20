-- Wymóg ma pierwszeństwo przed historycznym wyłączeniem dostępności.
insert into public.app_settings(key,value)
select 'mfa_enabled','true'::jsonb where exists (
  select from public.app_settings where key in ('mfa_enforced_for_admins','mfa_enforced_for_all') and value #>> '{}'='true')
on conflict(key) do update set value='true' where app_settings.value <> 'true';

drop policy if exists mfa_insert_guard on public.app_settings;
drop policy if exists mfa_update_guard on public.app_settings;
drop policy if exists mfa_delete_guard on public.app_settings;
create policy mfa_insert_guard on public.app_settings as restrictive for insert to anon,authenticated
 with check (key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all'));
create policy mfa_update_guard on public.app_settings as restrictive for update to anon,authenticated
 using (key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all'))
 with check (key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all'));
create policy mfa_delete_guard on public.app_settings as restrictive for delete to anon,authenticated
 using (key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all'));

create or replace function public.set_mfa_setting(_key text, _value boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare enabled boolean; admins boolean; everyone boolean;
begin
  if auth.uid() is null or public.has_role(auth.uid(),'super_admin') is not true
    or not exists(select from public.profiles where user_id=auth.uid() and account_status='active' and deleted_at is null)
  then raise insufficient_privilege; end if;
  if _key is null or _key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all') or _value is null
    then raise exception 'Invalid MFA setting'; end if;
  perform pg_advisory_xact_lock(hashtext('predikta.mfa.policy'));
  select coalesce(bool_or((value #>> '{}')::boolean) filter(where key='mfa_enabled'),false),
         coalesce(bool_or((value #>> '{}')::boolean) filter(where key='mfa_enforced_for_admins'),false),
         coalesce(bool_or((value #>> '{}')::boolean) filter(where key='mfa_enforced_for_all'),false)
    into enabled,admins,everyone from public.app_settings where key in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all');
  if _key='mfa_enabled' then
    enabled:=_value; admins:=enabled and admins; everyone:=enabled and everyone;
  elsif _key='mfa_enforced_for_admins' then admins:=_value;
  else everyone:=_value; end if;
  enabled:=enabled or admins or everyone;
  insert into public.app_settings(key,value) values
    ('mfa_enabled',to_jsonb(enabled)),('mfa_enforced_for_admins',to_jsonb(admins)),('mfa_enforced_for_all',to_jsonb(everyone))
    on conflict(key) do update set value=excluded.value where app_settings.value is distinct from excluded.value;
  return jsonb_build_object('enabled',enabled,'admins',admins,'all',everyone);
end $$;
revoke all on function public.set_mfa_setting(text,boolean) from public,anon;
grant execute on function public.set_mfa_setting(text,boolean) to authenticated;
