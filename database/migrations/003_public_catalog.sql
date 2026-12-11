-- 003: explicit public metadata projection, not an automatic view of staging.
-- Supabase roles anon and authenticated must exist. No scientific data is copied.
begin;
create table public.geolab_published_catalog (
  dataset_id text not null check (btrim(dataset_id)<>''),
  version text not null check (btrim(version)<>''),
  title text not null check (btrim(title)<>''),
  publisher text not null check (btrim(publisher)<>''),
  source_url text not null check (source_url like 'https://%'),
  license_id text not null check (btrim(license_id)<>''),
  license_url text not null check (license_url like 'https://%'),
  attribution text not null check (btrim(attribution)<>''),
  published_at timestamptz not null default now(),
  primary key(dataset_id,version),
  foreign key(dataset_id,version) references geolab.releases(dataset_id,version)
);
alter table public.geolab_published_catalog enable row level security;
revoke all on public.geolab_published_catalog from public, anon, authenticated;
grant select on public.geolab_published_catalog to anon, authenticated;
create policy geolab_public_catalog_read on public.geolab_published_catalog
  for select to anon, authenticated using (true);
-- Explicit projection. Keep empty until a controlled publication workflow is reviewed.
-- Never copy staging rows automatically. Do not grant client writes or expose geolab.
revoke all on schema geolab from anon, authenticated;
revoke all on all tables in schema geolab from anon, authenticated;
commit;
