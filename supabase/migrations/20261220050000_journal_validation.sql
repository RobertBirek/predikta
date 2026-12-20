-- Sprawdzamy nowe wpisy. Historyczne zestawy pozostają dostępne do odczytu.
create or replace trigger journal_validate_numbers
before insert or update of game_id,main_numbers,special_numbers on public.user_draw_journal
for each row execute function public.validate_draw_ticket();

alter table public.user_draw_journal drop constraint if exists journal_entry_values;
alter table public.user_draw_journal add constraint journal_entry_values check (
  length(btrim(title))>0 and status in ('draft','played','checked')
  and (cost is null or cost between 0 and 9999999999.99)
  and (win_amount is null or win_amount between 0 and 9999999999.99)
  and (play_date is null or isfinite(play_date)) and jsonb_typeof(tags)='array'
) not valid;

create or replace function public.check_journal_ticket() returns trigger
language plpgsql security invoker set search_path='' as $$
declare tag text;
begin
  if jsonb_typeof(new.tags)<>'array' then raise check_violation; end if;
  for tag in select value from jsonb_array_elements_text(new.tags) where value like 'ticket:%' loop
    if not exists(
      select from public.generated_sets s where s.user_id=new.user_id and s.game_id=new.game_id
      and s.id::text=substr(tag,8) and s.main_numbers=new.main_numbers and s.special_numbers=new.special_numbers
    ) then raise check_violation; end if;
  end loop;
  return new;
end $$;
revoke all on function public.check_journal_ticket() from public,anon,authenticated;
create or replace trigger journal_validate_ticket
before insert or update of tags,user_id,game_id,main_numbers,special_numbers on public.user_draw_journal
for each row execute function public.check_journal_ticket();

alter table public.user_draw_transactions drop constraint if exists wallet_movement;
alter table public.user_draw_transactions add constraint wallet_movement check(
  amount > 0 and amount <= 9999999999.99 and
  (category not in ('deposit','withdrawal') or (type=category and journal_entry_id is null))
) not valid;
drop policy if exists transaction_owner_guard on public.user_draw_transactions;
create policy transaction_owner_guard on public.user_draw_transactions as restrictive for all to authenticated
  using (user_id=auth.uid())
  with check(user_id=auth.uid() and (journal_entry_id is null or exists(
    select from public.user_draw_journal j where j.id=journal_entry_id and j.user_id=auth.uid()
  )));

-- Historia porównań ma bazować na momencie zapisu nadanym przez bazę.
revoke insert,update on public.generated_sets from public,anon,authenticated;
grant insert(game_id,user_id,generation_mode,main_numbers,special_numbers,filters_json,ai_used,disclaimer_shown),
  update(notify_min_hits,notify_from) on public.generated_sets to authenticated;
drop policy if exists generated_set_source on public.generated_sets;
create policy generated_set_source on public.generated_sets as restrictive for insert to authenticated
  with check(generation_mode in ('manual','random','hot','cold','balanced','pro','anti-popular','wheel')
    and not ai_used and disclaimer_shown);
