-- 007: descriptions readable before the snapshot. Catalog withdrawal hides them too.
-- The owner fills this table with a reviewed script made by geolab.dataset_profile.
begin;
create table public.geolab_public_dataset_profiles (
  dataset_id text not null,
  version text not null,
  profile jsonb not null check (
    jsonb_typeof(profile) = 'object'
    and profile #>> '{release,datasetId}' is not distinct from dataset_id
    and profile #>> '{release,version}' is not distinct from version
  ),
  card jsonb check (
    card is null or (
      jsonb_typeof(card) = 'object'
      and card #>> '{release,datasetId}' is not distinct from dataset_id
      and card #>> '{release,version}' is not distinct from version
    )
  ),
  primary key (dataset_id, version),
  foreign key (dataset_id, version) references geolab.releases
);
alter table public.geolab_public_dataset_profiles enable row level security;
revoke all on public.geolab_public_dataset_profiles from public, anon, authenticated;
grant select on public.geolab_public_dataset_profiles to anon, authenticated;
create policy geolab_public_profile_read on public.geolab_public_dataset_profiles
  for select to anon, authenticated using (
    exists (
      select 1 from public.geolab_published_catalog as catalog
      where catalog.dataset_id = geolab_public_dataset_profiles.dataset_id
        and catalog.version = geolab_public_dataset_profiles.version
    )
  );
notify pgrst, 'reload schema';
commit;
