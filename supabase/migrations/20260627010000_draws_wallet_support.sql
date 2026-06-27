begin;

alter table public.user_draw_transactions
  alter column journal_entry_id drop not null;

alter table public.user_draw_transactions
  add column if not exists category text not null default 'play_cost'
  check (category in ('deposit', 'withdrawal', 'play_cost', 'play_winning'));

alter table public.user_draw_transactions
  add column if not exists title text;

commit;
