begin;

-- Draws user-owned tables store auth.users.id in user_id. Early migrations
-- referenced profiles.id instead, which made inserts fail for normal users.
update public.generated_sets t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.user_draw_journal t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.user_draw_favorites t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.user_draw_transactions t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.draw_imports t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.draw_ai_explanations t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

update public.draw_user_subscriptions t
set user_id = p.user_id
from public.profiles p
where t.user_id = p.id
  and p.user_id is not null
  and t.user_id is distinct from p.user_id;

do $$
declare
  fk record;
begin
  for fk in
    select conrelid::regclass as table_name, conname
    from pg_constraint
    where contype = 'f'
      and confrelid = 'public.profiles'::regclass
      and conrelid in (
        'public.generated_sets'::regclass,
        'public.user_draw_journal'::regclass,
        'public.user_draw_favorites'::regclass,
        'public.user_draw_transactions'::regclass,
        'public.draw_imports'::regclass,
        'public.draw_ai_explanations'::regclass,
        'public.draw_user_subscriptions'::regclass
      )
      and conkey = array[
        (
          select attnum
          from pg_attribute
          where attrelid = conrelid
            and attname = 'user_id'
            and not attisdropped
        )
      ]
  loop
    execute format('alter table %s drop constraint %I', fk.table_name, fk.conname);
  end loop;
end $$;

alter table public.generated_sets
  add constraint generated_sets_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.user_draw_journal
  add constraint user_draw_journal_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.user_draw_favorites
  add constraint user_draw_favorites_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.user_draw_transactions
  add constraint user_draw_transactions_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.draw_imports
  add constraint draw_imports_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.draw_ai_explanations
  add constraint draw_ai_explanations_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.draw_user_subscriptions
  add constraint draw_user_subscriptions_user_id_auth_users_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;

alter table public.generated_sets validate constraint generated_sets_user_id_auth_users_fkey;
alter table public.user_draw_journal validate constraint user_draw_journal_user_id_auth_users_fkey;
alter table public.user_draw_favorites validate constraint user_draw_favorites_user_id_auth_users_fkey;
alter table public.user_draw_transactions validate constraint user_draw_transactions_user_id_auth_users_fkey;
alter table public.draw_imports validate constraint draw_imports_user_id_auth_users_fkey;
alter table public.draw_ai_explanations validate constraint draw_ai_explanations_user_id_auth_users_fkey;
alter table public.draw_user_subscriptions validate constraint draw_user_subscriptions_user_id_auth_users_fkey;

drop policy if exists "Public can read draw_sync_jobs" on public.draw_sync_jobs;

commit;
