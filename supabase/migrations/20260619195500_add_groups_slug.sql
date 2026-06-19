alter table public.groups
  add column if not exists slug text;

update public.groups
  set slug = regexp_replace(
    regexp_replace(lower(trim(name)), '[^a-z0-9]+', '-', 'g'),
    '^-+|-+$',
    '',
    'g'
  )
where slug is null or slug = '';

alter table public.groups
  alter column slug set not null;

create unique index if not exists groups_slug_key on public.groups (slug);
