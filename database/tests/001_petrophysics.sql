-- Synthetic transaction; rolled back. Run as schema owner.
begin;
insert into geolab.datasets values ('synthetic-db','Synthetic','GeoLab','https://example.invalid',null,now());
insert into geolab.releases(dataset_id,version) values ('synthetic-db','1');
insert into geolab.samples(dataset_id,version,sample_id,porosity_fraction,absolute_permeability_m2,origin) values ('synthetic-db','1','s1',0.2,1e-13,'synthetic');
insert into geolab.experiments(dataset_id,version,experiment_id,sample_id,measurement_method,branch,pressure_convention,saturation_basis,origin)
values ('synthetic-db','1','e1','s1','synthetic','drainage','nonwetting_minus_wetting','total','synthetic');
insert into geolab.capillary_points(dataset_id,version,experiment_id,point_index,capillary_pressure_pa,saturation_fraction,saturation_phase,origin)
values ('synthetic-db','1','e1',0,-100,0.9,'water','synthetic');
do $$ begin
  begin
    update geolab.releases set status='published' where dataset_id='synthetic-db';
    raise exception 'unreviewed publication accepted';
  exception when check_violation then null; end;
  begin
    update geolab.samples set porosity_fraction=1.2 where dataset_id='synthetic-db';
    raise exception 'invalid fraction accepted';
  exception when check_violation then null; end;
  begin
    update geolab.capillary_points set capillary_pressure_pa='NaN'::float8 where dataset_id='synthetic-db';
    raise exception 'nonfinite pressure accepted';
  exception when check_violation then null; end;
  begin
    update geolab.capillary_points set experiment_id='missing' where dataset_id='synthetic-db';
    raise exception 'missing experiment accepted';
  exception when foreign_key_violation then null; end;
  begin
    update geolab.samples set origin='measured' where dataset_id='synthetic-db';
    raise exception 'missing provenance accepted';
  exception when check_violation then null; end;
end $$;
rollback;
