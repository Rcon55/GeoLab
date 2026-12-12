-- Public data is an explicitly populated projection. Catalog withdrawal hides its pages.
begin;
create table public.geolab_public_dataset_pages (
  dataset_id text not null,
  version text not null,
  section text not null check (section in ('samples','experiments','results','conditions','fluids')),
  page integer not null check (page >= 0),
  row_count integer not null check (row_count between 0 and 500),
  records jsonb not null check (
    jsonb_typeof(records) = 'array' and jsonb_array_length(records) = row_count
  ),
  primary key (dataset_id, version, section, page),
  foreign key (dataset_id, version) references geolab.releases
);
alter table public.geolab_public_dataset_pages enable row level security;
revoke all on public.geolab_public_dataset_pages from public, anon, authenticated;
grant select on public.geolab_public_dataset_pages to anon, authenticated;
create policy geolab_public_dataset_read on public.geolab_public_dataset_pages
  for select to anon, authenticated using (
    exists (
      select 1 from public.geolab_published_catalog as catalog
      where catalog.dataset_id = geolab_public_dataset_pages.dataset_id
        and catalog.version = geolab_public_dataset_pages.version
    )
  );
notify pgrst, 'reload schema';
commit;
