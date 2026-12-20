-- PostgREST sprawdza podpis JWT. Token zadania nie ma sub, sesji ani AAL,
-- a rola anon nie może odczytywać profili i przypisań ról bezpośrednio.
create function public.get_scheduler_actor(p_scope text) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare
  claims jsonb := auth.jwt();
  actor uuid;
  issued bigint := (claims->>'iat')::bigint;
  expires bigint := (claims->>'exp')::bigint;
  current_epoch bigint := floor(extract(epoch from statement_timestamp()));
begin
  if claims->>'iss' is distinct from 'predikta-scheduler'
     or claims->>'role' is distinct from 'anon'
     or claims ?| array['sub','aal','session_id']
     or issued is null or expires is null or issued>current_epoch or expires<=current_epoch or expires>issued+300
     or p_scope is null or claims->>'worker_scope' is distinct from p_scope
     or not (
       p_scope in ('sync_fx_rates','POST /api/backups/create','GET /api/backups',
         'POST /api/draws/sync-current','POST /api/draws/trigger-sync','POST /api/draws/sync-prizes',
         'POST /api/draws/sync-jackpots','POST /api/draws/sync-highest-wins')
       or p_scope ~ '^DELETE /api/backups/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     ) then raise insufficient_privilege; end if;
  actor := (claims->>'worker_actor')::uuid;
  if actor is null or public.has_role(actor,'super_admin') is not true or not exists(
    select from public.profiles where user_id=actor and account_status='active' and deleted_at is null
  ) then raise insufficient_privilege; end if;
  return actor;
end $$;
revoke all on function public.get_scheduler_actor(text) from public,authenticated,service_role;
grant execute on function public.get_scheduler_actor(text) to anon;
notify pgrst,'reload schema';
