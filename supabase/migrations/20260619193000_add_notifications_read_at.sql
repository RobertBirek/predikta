alter table public.notifications
  add column if not exists read_at timestamptz;

create index if not exists idx_notifications_user_unread_read_at
  on public.notifications (user_id, is_read, read_at)
  where is_read = false;
