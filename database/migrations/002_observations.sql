-- 002: observation-oriented lab model. Only for an empty legacy scientific schema.
-- 001 remains immutable. Run after 001, once. Never expose geolab to client APIs.
begin;
lock table geolab.samples, geolab.experiments, geolab.capillary_points in access exclusive mode;
do $$ begin
  if exists(select 1 from geolab.samples) or exists(select 1 from geolab.experiments)
     or exists(select 1 from geolab.capillary_points) then
    raise exception 'Legacy sample/experiment/curve rows exist. Stop and design a lossless migration; no changes made.';
  end if;
end $$;
drop table geolab.capillary_points;
alter table geolab.samples
  drop column porosity_fraction, drop column absolute_permeability_m2, drop column permeability_method,
  add column sample_type text,
  add column parent_sample_id text,
  add column original_sample_label text,
  add column depth_reference text,
  add column description text,
  add foreign key(dataset_id,version,parent_sample_id) references geolab.samples,
  add check(parent_sample_id is distinct from sample_id);
-- Lithology/depth on the sample describe reported context, not unique analytical results.
alter table geolab.experiments rename column measurement_method to analysis_type;
alter table geolab.experiments
  drop column branch, drop column wetting_phase, drop column nonwetting_phase,
  drop column pressure_convention, drop column saturation_basis,
  drop column temperature_k, drop column confining_pressure_pa,
  drop column interfacial_tension_n_m, drop column contact_angle_deg,
  add column laboratory text,
  add column instrument_name text,
  add column instrument_model text,
  add column instrument_identifier text,
  add column protocol_reference text,
  add column performed_on date,
  add column started_at timestamptz,
  add column ended_at timestamptz,
  add column sample_preparation text,
  add column description text,
  add check(ended_at is null or started_at is null or ended_at>=started_at);

create table geolab.property_kinds (
  code text primary key, label text not null, canonical_unit text not null,
  minimum geolab.finite_number, maximum geolab.finite_number,
  phase_required boolean not null default false,
  unique(code,canonical_unit), check(minimum is null or maximum is null or minimum<=maximum)
);
insert into geolab.property_kinds values
 ('porosity','Porosity','1',0,1,false),
 ('absolute_permeability','Absolute permeability','m2',0,null,false),
 ('apparent_permeability','Apparent permeability','m2',0,null,false),
 ('effective_permeability','Effective phase permeability','m2',0,null,true),
 ('relative_permeability','Relative permeability','1',0,null,true),
 ('saturation','Phase saturation','1',0,1,true),
 ('capillary_pressure','Nonwetting minus wetting phase pressure','Pa',null,null,false),
 ('electrical_resistivity','Electrical resistivity','ohm.m',0,null,false),
 ('resistivity_index','Resistivity index','1',0,null,false),
 ('formation_factor','Formation factor','1',0,null,false),
 ('grain_density','Grain density','kg/m3',0,null,false),
 ('bulk_density','Bulk density','kg/m3',0,null,false),
 ('pore_volume','Pore volume','m3',0,null,false),
 ('bulk_volume','Bulk volume','m3',0,null,false),
 ('mineral_mass_fraction','Mineral mass fraction','1',0,1,false),
 ('nmr_t2','NMR transverse relaxation time','s',0,null,false),
 ('nmr_amplitude','NMR calibrated fractional amplitude','1',0,null,false);
-- Local controlled codes; mapping to Energistics UOM / OSDU is future work.
create table geolab.measurement_methods (
  code text primary key, label text not null, reference_url text
);
insert into geolab.measurement_methods(code,label) values
 ('unknown','Not reported'),('helium_expansion','Helium expansion'),
 ('liquid_saturation','Liquid saturation'),('gas_steady_state','Steady-state gas flow'),
 ('gas_pulse_decay','Gas pulse decay'),('liquid_steady_state','Steady-state liquid flow'),
 ('klinkenberg_extrapolation','Klinkenberg extrapolation'),
 ('micp','Mercury intrusion capillary pressure'),('porous_plate','Porous plate'),
 ('centrifuge','Centrifuge'),('dean_stark','Dean-Stark extraction'),
 ('electrical_measurement','Electrical measurement'),('nmr','NMR'),('xrd','X-ray diffraction'),
 ('calculation','Calculation / model');
create type geolab.fluid_phase as enum ('water','oil','gas','mercury','supercritical','other','unknown');
create table geolab.condition_sets (
  dataset_id text not null,version text not null,experiment_id text not null,
  condition_set_id text not null check(btrim(condition_set_id)<>''),
  description text,
  primary key(dataset_id,version,experiment_id,condition_set_id),
  foreign key(dataset_id,version,experiment_id) references geolab.experiments
);
create table geolab.condition_kinds (
  code text primary key,canonical_unit text not null,
  minimum geolab.finite_number,maximum geolab.finite_number,
  unique(code,canonical_unit)
);
insert into geolab.condition_kinds values
 ('temperature','K',0,null),
 ('confining_pressure','Pa',null,null),('pore_pressure','Pa',null,null),
 ('inlet_pressure','Pa',null,null),('outlet_pressure','Pa',null,null),
 ('differential_pressure','Pa',null,null),('effective_stress','Pa',null,null),
 ('interfacial_tension','N/m',0,null),('contact_angle','deg',0,180),
 ('fluid_salinity_mass_fraction','1',0,1),('fluid_viscosity','Pa.s',0,null),
 ('fluid_density','kg/m3',0,null),('flow_rate','m3/s',null,null),
 ('electrical_frequency','Hz',0,null);
create table geolab.condition_fluids (
  dataset_id text not null,version text not null,experiment_id text not null,condition_set_id text not null,
  fluid_id text not null check(btrim(fluid_id)<>''),
  phase geolab.fluid_phase not null,
  fluid_name text, wetting_role text not null default 'unknown' check(wetting_role in ('wetting','nonwetting','intermediate','unknown')),
  composition_notes text,
  primary key(dataset_id,version,experiment_id,condition_set_id,fluid_id),
  foreign key(dataset_id,version,experiment_id,condition_set_id) references geolab.condition_sets
);
create table geolab.conditions (
  dataset_id text not null,version text not null,experiment_id text not null,condition_set_id text not null,
  condition_id text not null check(btrim(condition_id)<>''),
  kind_code text not null, unit_code text not null,
  value geolab.finite_number not null,
  pressure_reference text check(pressure_reference in ('absolute','gauge','differential','unknown')),
  fluid_id text, secondary_fluid_id text,
  original_value text, original_unit text,
  source_file_id text,source_locator text,
  origin geolab.measurement_origin not null,
  primary key(dataset_id,version,experiment_id,condition_set_id,condition_id),
  foreign key(dataset_id,version,experiment_id,condition_set_id) references geolab.condition_sets,
  foreign key(kind_code,unit_code) references geolab.condition_kinds(code,canonical_unit),
  foreign key(dataset_id,version,experiment_id,condition_set_id,fluid_id) references geolab.condition_fluids,
  foreign key(dataset_id,version,experiment_id,condition_set_id,secondary_fluid_id) references geolab.condition_fluids,
  foreign key(dataset_id,version,source_file_id) references geolab.source_files,
  check((kind_code in ('confining_pressure','pore_pressure','inlet_pressure','outlet_pressure','differential_pressure')) = (pressure_reference is not null)),
  check(kind_code<>'differential_pressure' or pressure_reference in ('differential','unknown')),
  check(pressure_reference is distinct from 'absolute' or value>=0),
  check(kind_code<>'temperature' or value>0),
  check(secondary_fluid_id is null or (fluid_id is not null and secondary_fluid_id<>fluid_id)),
  check(origin='synthetic' or (source_file_id is not null and nullif(btrim(source_locator),'') is not null and original_value is not null and nullif(btrim(original_unit),'') is not null))
);
create table geolab.measurement_steps (
  dataset_id text not null,version text not null,experiment_id text not null,
  step_id text not null check(btrim(step_id)<>''),
  step_index integer not null check(step_index>=0),
  condition_set_id text,
  cycle_index integer check(cycle_index>=0),
  branch text not null default 'unknown' check(branch in ('drainage','imbibition','other','unknown')),
  elapsed_seconds geolab.finite_number check(elapsed_seconds>=0),
  observed_at timestamptz,
  primary key(dataset_id,version,experiment_id,step_id),
  unique(dataset_id,version,experiment_id,step_index),
  foreign key(dataset_id,version,experiment_id) references geolab.experiments,
  foreign key(dataset_id,version,experiment_id,condition_set_id) references geolab.condition_sets
);
create table geolab.measurement_series (
  dataset_id text not null,version text not null,experiment_id text not null,
  series_id text not null check(btrim(series_id)<>''),
  property_code text not null, unit_code text not null,
  method_code text not null references geolab.measurement_methods,
  phase geolab.fluid_phase,
  saturation_basis text check(saturation_basis in ('total','effective','unknown')),
  porosity_basis text check(porosity_basis in ('total','effective','connected','unknown')),
  direction text check(direction in ('axial','radial','horizontal','vertical','other','unknown')),
  constituent text,
  -- For Pc, phase_a minus phase_b, with wetting convention specified when known.
  pressure_phase_a geolab.fluid_phase,pressure_phase_b geolab.fluid_phase,
  pressure_convention text check(pressure_convention in ('nonwetting_minus_wetting','phase_a_minus_phase_b','unknown')),
  description text,
  primary key(dataset_id,version,experiment_id,series_id),
  foreign key(dataset_id,version,experiment_id) references geolab.experiments,
  foreign key(property_code,unit_code) references geolab.property_kinds(code,canonical_unit),
  check((property_code='saturation')=(saturation_basis is not null)),
  check((property_code='porosity')=(porosity_basis is not null)),
  check((property_code='capillary_pressure')=(pressure_convention is not null)),
  check(property_code='capillary_pressure' or (pressure_phase_a is null and pressure_phase_b is null)),
  check(property_code<>'capillary_pressure' or (pressure_phase_a is not null and pressure_phase_b is not null)),
  check(pressure_phase_a is null or pressure_phase_b is null or pressure_phase_a<>pressure_phase_b or pressure_phase_a in ('unknown','other')),
  check(property_code<>'mineral_mass_fraction' or nullif(btrim(constituent),'') is not null),
  check(property_code<>'mineral_mass_fraction' or constituent is not null)
);
create table geolab.measurements (
  dataset_id text not null,version text not null,experiment_id text not null,
  series_id text not null,step_id text not null,
  replicate_index integer not null default 0 check(replicate_index>=0),
  value geolab.finite_number not null,
  uncertainty geolab.finite_number check(uncertainty>=0),
  uncertainty_kind text check(uncertainty_kind in ('standard','expanded','other','unknown')),
  condition_set_id text, -- explicit complete replacement for step conditions, not a partial merge
  origin geolab.measurement_origin not null,
  quality_flag text not null default 'unreviewed' check(quality_flag in ('unreviewed','accepted','suspect','rejected')),
  original_value text, original_unit text,
  source_file_id text,source_locator text,
  processing_reference text,
  primary key(dataset_id,version,experiment_id,series_id,step_id,replicate_index),
  foreign key(dataset_id,version,experiment_id,series_id) references geolab.measurement_series,
  foreign key(dataset_id,version,experiment_id,step_id) references geolab.measurement_steps,
  foreign key(dataset_id,version,experiment_id,condition_set_id) references geolab.condition_sets,
  foreign key(dataset_id,version,source_file_id) references geolab.source_files,
  check((uncertainty is null)=(uncertainty_kind is null)),
  check(origin='synthetic' or (source_file_id is not null and nullif(btrim(source_locator),'') is not null and original_value is not null and nullif(btrim(original_unit),'') is not null))
);
-- Bounds and required phase are checked from controlled dictionaries.
create function geolab.validate_series() returns trigger language plpgsql as $$
begin
  if (select phase_required from geolab.property_kinds where code=new.property_code)
      and new.phase is null then raise exception 'Phase required for %',new.property_code using errcode='23514'; end if;
  return new;
end $$;
create trigger series_validate before insert or update on geolab.measurement_series for each row execute function geolab.validate_series();
create function geolab.validate_measurement() returns trigger language plpgsql as $$
declare p geolab.property_kinds%rowtype;
begin
  select k.* into p from geolab.measurement_series s join geolab.property_kinds k on k.code=s.property_code
    where (s.dataset_id,s.version,s.experiment_id,s.series_id)=(new.dataset_id,new.version,new.experiment_id,new.series_id);
  if (p.minimum is not null and new.value<p.minimum) or (p.maximum is not null and new.value>p.maximum)
    then raise exception 'Value outside range for %',p.code using errcode='23514'; end if;
  return new;
end $$;
create trigger measurement_validate before insert or update on geolab.measurements for each row execute function geolab.validate_measurement();
create function geolab.validate_condition() returns trigger language plpgsql as $$
declare p geolab.condition_kinds%rowtype;
begin
  select * into p from geolab.condition_kinds where code=new.kind_code;
  if (p.minimum is not null and new.value<p.minimum) or (p.maximum is not null and new.value>p.maximum)
    then raise exception 'Condition outside range for %',p.code using errcode='23514'; end if;
  return new;
end $$;
create trigger condition_validate before insert or update on geolab.conditions for each row execute function geolab.validate_condition();
-- Do not reinterpret populated series in place; corrections create a new series/release.
create function geolab.protect_series_semantics() returns trigger language plpgsql as $$
begin
  if exists(select 1 from geolab.measurements m where
    (m.dataset_id,m.version,m.experiment_id,m.series_id)=(old.dataset_id,old.version,old.experiment_id,old.series_id))
    and new is distinct from old then raise exception 'Populated series is immutable; create a new series' using errcode='23514'; end if;
  return new;
end $$;
create trigger series_protect before update on geolab.measurement_series for each row execute function geolab.protect_series_semantics();
create index series_property_idx on geolab.measurement_series(property_code,method_code,phase);
create index measurement_step_idx on geolab.measurements(dataset_id,version,experiment_id,step_id);
-- Analytical long view. No automatic cross-series joins, averaging or phase conversion.
create view geolab.observations with (security_invoker=true) as
select m.dataset_id,m.version,e.sample_id,m.experiment_id,m.series_id,m.step_id,m.replicate_index,
 s.property_code,s.unit_code,s.method_code,s.phase,s.saturation_basis,s.porosity_basis,s.direction,
 s.constituent,s.pressure_phase_a,s.pressure_phase_b,s.pressure_convention,
 t.step_index,t.cycle_index,t.branch,t.elapsed_seconds,t.observed_at,
 coalesce(m.condition_set_id,t.condition_set_id) as effective_condition_set_id,
 m.value,m.uncertainty,m.uncertainty_kind,m.origin,m.quality_flag,m.original_value,m.original_unit,
 m.source_file_id,m.source_locator,m.processing_reference
from geolab.measurements m
join geolab.measurement_series s using(dataset_id,version,experiment_id,series_id)
join geolab.measurement_steps t using(dataset_id,version,experiment_id,step_id)
join geolab.experiments e using(dataset_id,version,experiment_id);
do $$ declare t text; begin
  foreach t in array array['property_kinds','measurement_methods','condition_kinds','condition_sets','condition_fluids','conditions','measurement_steps','measurement_series','measurements'] loop
    execute format('alter table geolab.%I enable row level security',t);
  end loop;
end $$;
revoke all on all tables in schema geolab from public;
commit;
