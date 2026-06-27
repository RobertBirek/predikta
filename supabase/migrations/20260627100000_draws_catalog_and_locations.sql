begin;

create table if not exists public.draw_catalog_items (
  id uuid primary key default gen_random_uuid(),
  catalog_type text not null check (catalog_type in ('scratch', 'little_game', 'instant_ticket')),
  external_id bigint,
  name text not null,
  description text,
  price numeric(10, 2),
  status text,
  highest_win numeric(14, 2),
  image_url text,
  date_release timestamptz,
  date_sales_end timestamptz,
  raw_payload jsonb not null default '{}',
  source_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_catalog_items_source_ref_unique unique (source_ref)
);

create table if not exists public.draw_locations (
  id uuid primary key default gen_random_uuid(),
  location_type text not null check (location_type in ('point', 'department')),
  name text not null,
  address text,
  city text,
  zip_code text,
  phone text,
  email text,
  gps_lat numeric(10, 7),
  gps_lng numeric(10, 7),
  opening_hours jsonb default '[]',
  source_ref text,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint draw_locations_source_ref_unique unique (source_ref)
);

alter table public.draw_catalog_items enable row level security;
alter table public.draw_locations enable row level security;

create policy "Authenticated users can read draw_catalog_items"
  on public.draw_catalog_items for select to authenticated using (true);

create policy "Authenticated users can read draw_locations"
  on public.draw_locations for select to authenticated using (true);

create policy "Public can read draw_catalog_items"
  on public.draw_catalog_items for select to anon using (true);

create policy "Public can read draw_locations"
  on public.draw_locations for select to anon using (true);

create policy "Admin and service_role can manage draw_catalog_items"
  on public.draw_catalog_items for all to authenticated
  using (public.is_admin_or_super_admin(auth.uid()))
  with check (public.is_admin_or_super_admin(auth.uid()));

create policy "Admin and service_role can manage draw_locations"
  on public.draw_locations for all to authenticated
  using (public.is_admin_or_super_admin(auth.uid()))
  with check (public.is_admin_or_super_admin(auth.uid()));

create index if not exists idx_draw_catalog_type on public.draw_catalog_items (catalog_type);
create index if not exists idx_draw_locations_type on public.draw_locations (location_type);
create index if not exists idx_draw_locations_city on public.draw_locations (city);

commit;
