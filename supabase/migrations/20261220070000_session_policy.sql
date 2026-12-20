-- Brakujące historyczne wartości były domyślnie wyłączone. Po migracji
-- polityka musi być kompletna; błąd odczytu nie może zdejmować blokady.
insert into public.app_settings(key,value) values
  ('mfa_enabled','false'),('mfa_enforced_for_admins','false'),('mfa_enforced_for_all','false')
on conflict(key) do nothing;

-- Zachowaj zamknięty kontrakt RLS dla odtwarzania. Trigger działa jako
-- wywołujący: klient nie może ustawić current_user właściciela RPC.
drop policy mfa_insert_guard on public.app_settings;
drop policy mfa_update_guard on public.app_settings;
drop policy mfa_delete_guard on public.app_settings;
revoke truncate, trigger on public.app_settings from public, anon, authenticated;
create function public.guard_mfa_settings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare keys constant text[] := array['mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all'];
begin
  if current_user in ('authenticated','anon') and (
    (tg_op <> 'INSERT' and old.key=any(keys)) or (tg_op <> 'DELETE' and new.key=any(keys))
  ) then raise insufficient_privilege; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.guard_mfa_settings() from public,anon,authenticated;
create trigger guard_mfa_settings before insert or update or delete on public.app_settings
for each row execute function public.guard_mfa_settings();

create function public.read_mfa_settings(out enabled boolean, out admins boolean, out everyone boolean)
language plpgsql stable security invoker set search_path='' as $$
begin
  select bool_or((value #>> '{}')='true') filter(where key='mfa_enabled'),
         bool_or((value #>> '{}')='true') filter(where key='mfa_enforced_for_admins'),
         bool_or((value #>> '{}')='true') filter(where key='mfa_enforced_for_all')
  into enabled,admins,everyone from public.app_settings
  where key in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all')
    and value #>> '{}' in ('true','false');
  if enabled is null or admins is null or everyone is null or (not enabled and (admins or everyone)) then
    raise check_violation using message='Invalid MFA policy';
  end if;
end $$;
revoke all on function public.read_mfa_settings() from public,anon,authenticated;

-- Zwraca wyłącznie decyzje dotyczące bieżącego użytkownika; ani flag
-- globalnych wymuszeń, ani danych osobowych, ani identyfikatorów TOTP.
create function public.get_session_policy() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  level text := auth.jwt()->>'aal';
  flags record;
  age_required boolean;
begin
  if actor is null or level is null or level not in ('aal1','aal2') then raise insufficient_privilege; end if;
  -- O rozstrzygnięciu decyduje zapis oświadczenia. Dotyczy też kont
  -- założonych poza formularzem rejestracji lub po przerwanym zapisie.
  select not exists(select from public.registration_age_attestations a where a.user_id=actor)
    into age_required from auth.users u join public.profiles p on p.user_id=u.id
    where u.id=actor and p.account_status='active' and p.deleted_at is null;
  if not found then raise insufficient_privilege; end if;
  select * into flags from public.read_mfa_settings();
  return jsonb_build_object(
    'enabled',flags.enabled,
    'required',flags.everyone or (flags.admins and public.is_admin(actor)),
    'verified',level='aal2' and exists(
      select from auth.mfa_factors where user_id=actor and factor_type='totp' and status='verified'),
    'age_required',age_required);
end $$;
revoke all on function public.get_session_policy() from public,anon,service_role;
grant execute on function public.get_session_policy() to authenticated;

create function public.session_access_allowed() returns boolean
language plpgsql stable security invoker set search_path='' as $$
declare policy jsonb;
begin
  policy:=public.get_session_policy();
  return coalesce(policy @> '{"age_required":false}' and
    (policy @> '{"required":false}' or policy @> '{"verified":true}'),false);
exception when insufficient_privilege or check_violation then
  -- W RLS Realtime odmowa jednego odbiorcy nie przerywa całej dostawy.
  return false;
end $$;
revoke all on function public.session_access_allowed() from public,anon,service_role;
grant execute on function public.session_access_allowed() to authenticated;

-- Storage łączy się bezpośrednio z bazą. Warunek uzupełnia istniejące
-- ograniczenia właściciela, zasobnika i uprawnień, także przy zapisie.
create policy storage_session_access on storage.objects as restrictive for all to authenticated
  using ((select public.session_access_allowed()));
create policy storage_session_access on storage.buckets as restrictive for all to authenticated
  using ((select public.session_access_allowed()));

create or replace function public.set_mfa_setting(_key text, _value boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare flags record;
begin
  if auth.uid() is null or public.has_role(auth.uid(),'super_admin') is not true then raise insufficient_privilege; end if;
  if _key is null or _key not in ('mfa_enabled','mfa_enforced_for_admins','mfa_enforced_for_all') or _value is null
    then raise exception 'Invalid MFA setting'; end if;
  perform pg_advisory_xact_lock(hashtext('predikta.mfa.policy'));
  -- Ponowna autoryzacja wewnątrz blokady, również po oczekiwaniu na zapis
  -- z innej sesji. Wymóg obejmuje super_admina w obu trybach wymuszenia.
  if public.has_role(auth.uid(),'super_admin') is not true or public.session_access_allowed() is not true
    then raise insufficient_privilege; end if;
  select * into flags from public.read_mfa_settings();
  if _key='mfa_enabled' then
    flags.enabled:=_value; flags.admins:=_value and flags.admins; flags.everyone:=_value and flags.everyone;
  elsif _key='mfa_enforced_for_admins' then flags.admins:=_value;
  else flags.everyone:=_value; end if;
  flags.enabled:=flags.enabled or flags.admins or flags.everyone;
  update public.app_settings s set value=v.value
  from (values ('mfa_enabled',to_jsonb(flags.enabled)),('mfa_enforced_for_admins',to_jsonb(flags.admins)),
               ('mfa_enforced_for_all',to_jsonb(flags.everyone))) v(key,value)
  where s.key=v.key and s.value is distinct from v.value;
  return jsonb_build_object('enabled',flags.enabled,'admins',flags.admins,'all',flags.everyone);
end $$;

-- Każde uwierzytelnione żądanie PostgREST przechodzi tę samą kontrolę
-- przed RLS, także dla funkcji SECURITY DEFINER. Konfiguracja TOTP odbywa
-- się w GoTrue, a potwierdzenie wieku w oddzielnym endpointcie API.
create function public.enforce_session_policy() returns void
language plpgsql stable security invoker set search_path='' as $$
begin
  if current_user<>'authenticated' or current_setting('request.path',true) in (
    '/rpc/get_session_policy','/rpc/get_setup_status','/rpc/mark_profile_last_login','/rpc/log_audit_event'
  ) then return; end if;
  if public.session_access_allowed() is not true then raise insufficient_privilege; end if;
end $$;
revoke all on function public.enforce_session_policy() from public;
grant execute on function public.enforce_session_policy() to anon,authenticated,service_role;
alter role authenticator set pgrst.db_pre_request='public.enforce_session_policy';
notify pgrst,'reload config';
notify pgrst,'reload schema';
