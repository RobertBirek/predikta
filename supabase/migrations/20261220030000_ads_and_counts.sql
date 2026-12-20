-- Dwa historyczne seedy mogły utworzyć dwa różne rekordy. Zachowaj
-- ostatnio edytowany, przy konflikcie wymagaj ręcznego włączenia emisji.
do $$
declare chosen uuid;
begin
  lock table public.ad_settings in access exclusive mode;
  select id into chosen from public.ad_settings order by updated_at desc,created_at desc,id desc limit 1;
  if chosen is null then insert into public.ad_settings default values;
  elsif (select count(*)>1 from public.ad_settings) then
    delete from public.ad_settings where id<>chosen;
    update public.ad_settings set is_enabled=false where id=chosen;
  end if;
end $$;
create unique index if not exists ad_settings_singleton on public.ad_settings ((true));

-- RLS wykonującego, sumy przed limitem odpowiedzi PostgREST.
create or replace function public.page_counts() returns table(page text,views bigint,clicks bigint,sessions bigint)
language sql stable security invoker set search_path='' as $$
  select a.page,count(*) filter(where event_type='view'),count(*) filter(where event_type='click'),
    count(distinct nullif(session_id,'')) from public.page_analytics a
    group by grouping sets((),(a.page)) order by a.page nulls first
$$;
create or replace function public.section_counts() returns table(section_id uuid,views bigint,clicks bigint)
language sql stable security invoker set search_path='' as $$
  select a.section_id,count(*) filter(where event_type='view'),count(*) filter(where event_type='click')
  from public.section_analytics a group by a.section_id
$$;
revoke all on function public.page_counts(),public.section_counts() from public,anon;
grant execute on function public.page_counts(),public.section_counts() to authenticated,service_role;
