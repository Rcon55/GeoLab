-- Supabase-only migration. Administrator membership is owner-managed, never self-service.
begin;
create table public.geolab_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.geolab_admins enable row level security;
revoke all on public.geolab_admins from public,anon,authenticated;
grant select on public.geolab_admins to authenticated;
create policy geolab_admin_self on public.geolab_admins for select to authenticated
 using (user_id=(select auth.uid()));

create table public.geolab_intake (
  intake_id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  title text not null check(length(btrim(title)) between 1 and 500),
  publisher text not null check(length(btrim(publisher)) between 1 and 300),
  source_url text not null check(source_url like 'https://%' and length(source_url)<=2000),
  doi text check(length(doi)<=300),
  license_id text not null check(length(btrim(license_id)) between 1 and 150),
  license_url text not null check(license_url like 'https://%' and length(license_url)<=2000),
  attribution text not null check(length(btrim(attribution)) between 1 and 3000),
  rights_notes text not null check(length(btrim(rights_notes)) between 1 and 4000),
  retention_confirmed boolean not null check(retention_confirmed),
  created_at timestamptz not null default now(),
  unique(intake_id,owner_id)
);
alter table public.geolab_intake enable row level security;
revoke all on public.geolab_intake from public,anon,authenticated;
grant select,insert on public.geolab_intake to authenticated;
create policy geolab_intake_read on public.geolab_intake for select to authenticated using (
 owner_id=(select auth.uid()) and exists(select 1 from public.geolab_admins a where a.user_id=(select auth.uid())));
create policy geolab_intake_insert on public.geolab_intake for insert to authenticated with check (
 owner_id=(select auth.uid()) and exists(select 1 from public.geolab_admins a where a.user_id=(select auth.uid())));

create table public.geolab_intake_files (
 file_id uuid primary key,
 intake_id uuid not null,
 owner_id uuid not null default auth.uid(),
 original_name text not null check(length(original_name) between 1 and 500),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 size_bytes bigint not null check(size_bytes between 1 and 6291456),
 object_key text generated always as (owner_id::text||'/'||intake_id::text||'/'||file_id::text) stored unique,
 created_at timestamptz not null default now(),
 foreign key(intake_id,owner_id) references public.geolab_intake(intake_id,owner_id)
);
alter table public.geolab_intake_files enable row level security;
revoke all on public.geolab_intake_files from public,anon,authenticated;
grant select,insert on public.geolab_intake_files to authenticated;
create policy geolab_intake_files_read on public.geolab_intake_files for select to authenticated using (
 owner_id=(select auth.uid()) and exists(select 1 from public.geolab_admins a where a.user_id=(select auth.uid())));
create policy geolab_intake_files_insert on public.geolab_intake_files for insert to authenticated with check (
 owner_id=(select auth.uid()) and exists(select 1 from public.geolab_admins a where a.user_id=(select auth.uid())));
-- Raw object keys must correspond to a prior reservation owned by the current allowed administrator.
-- No overwrite, delete, or processed-dataset access from this UI.
create policy geolab_raw_insert on storage.objects for insert to authenticated with check (
 bucket_id='raw-datasets' and exists(select 1 from public.geolab_intake_files f
 where f.object_key=storage.objects.name and f.owner_id=(select auth.uid())));
create policy geolab_raw_read on storage.objects for select to authenticated using (
 bucket_id='raw-datasets' and exists(select 1 from public.geolab_intake_files f
 where f.object_key=storage.objects.name and f.owner_id=(select auth.uid())));
commit;
