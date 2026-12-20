-- Postgres Changes korzysta z RLS, ale nie wywołuje hooka PostgREST.
-- Te trzy tabele mają zamknięty kontrakt RLS w weryfikatorze odtwarzania.
-- Klienci potrzebują tylko sygnału do ponownego pobrania danych przez API.
alter publication supabase_realtime drop table public.notifications, public.webhooks, public.app_settings;

create table public.realtime_refresh (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('notifications','webhooks','app_settings')),
  user_id uuid references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  check ((topic='notifications')=(user_id is not null)),
  unique nulls not distinct (topic,user_id)
);
alter table public.realtime_refresh enable row level security;
revoke all on public.realtime_refresh from public,anon,authenticated;
grant select on public.realtime_refresh to authenticated;
create policy realtime_refresh_read on public.realtime_refresh for select to authenticated
  using ((select public.session_access_allowed()) and
    (user_id=auth.uid() or (user_id is null and public.is_admin(auth.uid()))));

-- Jeden sygnał na odbiorcę, bez historii i bez treści zmienionego wiersza.
-- Klucz główny jest losowy: zdarzenie DELETE nie zawiera identyfikatora konta.
create function public.signal_realtime_refresh() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
  if tg_table_name='notifications' then
    recipient:=case when tg_op='DELETE' then old.user_id else new.user_id end;
    if not exists(select from auth.users where id=recipient) then return null; end if;
  end if;
  insert into public.realtime_refresh(topic,user_id) values(tg_table_name,recipient)
    on conflict (topic,user_id) do update set revision=excluded.revision;
  return null;
end $$;
revoke all on function public.signal_realtime_refresh() from public,anon,authenticated;
create trigger signal_realtime_refresh after insert or update or delete on public.notifications
  for each row execute function public.signal_realtime_refresh();
create trigger signal_realtime_refresh after insert or update or delete on public.webhooks
  for each row execute function public.signal_realtime_refresh();
create trigger signal_realtime_refresh after insert or update or delete on public.app_settings
  for each row execute function public.signal_realtime_refresh();
alter publication supabase_realtime add table public.realtime_refresh;

-- Pozostałe kanały prywatne mogą sprawdzać sesję na tabeli źródłowej.
-- branding_settings już udostępnia publiczny wygląd strony przed logowaniem.
create policy realtime_session on public.webhook_logs as restrictive for select to authenticated
  using ((select public.session_access_allowed()));
create policy realtime_session on public.branding_themes as restrictive for select to authenticated
  using ((select public.session_access_allowed()));
