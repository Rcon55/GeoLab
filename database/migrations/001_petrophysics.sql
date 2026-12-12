-- GeoLab PostgreSQL 16+, first private ingestion schema.
-- Do not add geolab to Supabase's exposed schemas. Public reads will use a reviewed API.
begin;
create schema geolab;
revoke all on schema geolab from public;
create domain geolab.finite_number as double precision
  check (value > '-Infinity'::double precision and value < 'Infinity'::double precision);
create domain geolab.fraction as geolab.finite_number check (value between 0 and 1);
create type geolab.measurement_origin as enum ('measured','calculated','synthetic');
create table geolab.datasets (
  dataset_id text primary key check (btrim(dataset_id)<>''),
  title text not null check (btrim(title)<>''),
  publisher text not null,
  source_url text not null check (source_url like 'https://%'),
  doi text,
  created_at timestamptz not null default now()
);
create table geolab.releases (
  dataset_id text not null references geolab.datasets,
  version text not null check (btrim(version)<>''),
  license_id text,
  license_url text,
  attribution text,
  rights_review text not null default 'pending' check (rights_review in ('pending','approved','rejected')),
  redistribution_allowed boolean not null default false,
  commercial_training_allowed boolean not null default false,
  review_notes text,
  reviewed_at timestamptz,
  status text not null default 'staging' check (status in ('staging','validated','published')),
  transform_version text,
  primary key(dataset_id,version),
  check (status<>'published' or (rights_review='approved' and redistribution_allowed and
    nullif(btrim(license_id),'') is not null and nullif(btrim(license_url),'') is not null and
    nullif(btrim(attribution),'') is not null and reviewed_at is not null and
    nullif(btrim(review_notes),'') is not null and nullif(btrim(transform_version),'') is not null))
);
create table geolab.source_files (
  dataset_id text not null,
  version text not null,
  file_id text not null check (btrim(file_id)<>''),
  original_name text not null,
  source_url text not null check (source_url like 'https://%'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null check(size_bytes>=0),
  retrieved_at timestamptz not null,
  object_key text,
  file_license_id text,
  file_license_url text,
  file_rights_review text not null default 'pending' check(file_rights_review in ('pending','approved','rejected')),
  primary key(dataset_id,version,file_id),
  foreign key(dataset_id,version) references geolab.releases
);
create table geolab.samples (
  dataset_id text not null,
  version text not null,
  sample_id text not null check (btrim(sample_id)<>''),
  field_id text,well_id text,depth_m geolab.finite_number,lithology text,
  porosity_fraction geolab.fraction,
  absolute_permeability_m2 geolab.finite_number check(absolute_permeability_m2>=0),
  permeability_method text,
  origin geolab.measurement_origin not null,
  source_file_id text,source_locator text,
  primary key(dataset_id,version,sample_id),
  foreign key(dataset_id,version) references geolab.releases,
  foreign key(dataset_id,version,source_file_id) references geolab.source_files,
  check(origin='synthetic' or (source_file_id is not null and nullif(btrim(source_locator),'') is not null))
);
create table geolab.experiments (
  dataset_id text not null,version text not null,experiment_id text not null check(btrim(experiment_id)<>''),
  sample_id text not null,
  measurement_method text not null,
  branch text not null check(branch in ('drainage','imbibition','other','unknown')),
  wetting_phase text,nonwetting_phase text,
  pressure_convention text not null check(pressure_convention='nonwetting_minus_wetting'),
  saturation_basis text not null check(saturation_basis in ('total','effective','unknown')),
  temperature_k geolab.finite_number check(temperature_k>0),
  confining_pressure_pa geolab.finite_number check(confining_pressure_pa>=0),
  interfacial_tension_n_m geolab.finite_number check(interfacial_tension_n_m>0),
  contact_angle_deg geolab.finite_number check(contact_angle_deg between 0 and 180),
  origin geolab.measurement_origin not null,
  source_file_id text,source_locator text,
  primary key(dataset_id,version,experiment_id),
  foreign key(dataset_id,version,sample_id) references geolab.samples,
  foreign key(dataset_id,version,source_file_id) references geolab.source_files,
  check(origin='synthetic' or (source_file_id is not null and nullif(btrim(source_locator),'') is not null))
);
create table geolab.capillary_points (
  dataset_id text not null,version text not null,experiment_id text not null,
  point_index integer not null check(point_index>=0),
  capillary_pressure_pa geolab.finite_number not null,
  saturation_fraction geolab.fraction not null,
  saturation_phase text not null check(btrim(saturation_phase)<>''),
  origin geolab.measurement_origin not null,
  source_file_id text,source_locator text,
  primary key(dataset_id,version,experiment_id,point_index),
  foreign key(dataset_id,version,experiment_id) references geolab.experiments,
  foreign key(dataset_id,version,source_file_id) references geolab.source_files,
  check(origin='synthetic' or (source_file_id is not null and nullif(btrim(source_locator),'') is not null))
);
create index samples_lithology_idx on geolab.samples(lithology);
create index experiments_sample_idx on geolab.experiments(dataset_id,version,sample_id);
-- Defense in depth: no public grants or policies yet. Ingestion uses a controlled owner/admin path.
alter table geolab.datasets enable row level security;
alter table geolab.releases enable row level security;
alter table geolab.source_files enable row level security;
alter table geolab.samples enable row level security;
alter table geolab.experiments enable row level security;
alter table geolab.capillary_points enable row level security;
revoke all on all tables in schema geolab from public;
commit;
