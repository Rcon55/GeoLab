begin;
insert into geolab.datasets(dataset_id,title,publisher,source_url) values ('obs-test','Synthetic','GeoLab','https://example.invalid');
insert into geolab.releases(dataset_id,version) values ('obs-test','1');
insert into geolab.samples(dataset_id,version,sample_id,origin) values ('obs-test','1','s1','synthetic');
insert into geolab.experiments(dataset_id,version,experiment_id,sample_id,analysis_type,origin) values
 ('obs-test','1','e1','s1','RCA','synthetic'),('obs-test','1','e2','s1','SCAL','synthetic');
insert into geolab.condition_sets values ('obs-test','1','e1','c1','Low pressure'),('obs-test','1','e1','c2','High pressure');
insert into geolab.conditions(dataset_id,version,experiment_id,condition_set_id,condition_id,kind_code,unit_code,value,pressure_reference,origin)
values ('obs-test','1','e1','c1','p','confining_pressure','Pa',1000000,'gauge','synthetic'),
 ('obs-test','1','e1','c2','p','confining_pressure','Pa',20000000,'gauge','synthetic');
insert into geolab.measurement_steps(dataset_id,version,experiment_id,step_id,step_index,condition_set_id) values
 ('obs-test','1','e1','t0',0,'c1'),('obs-test','1','e1','t1',1,'c2'),('obs-test','1','e2','t0',0,null);
insert into geolab.measurement_series(dataset_id,version,experiment_id,series_id,property_code,unit_code,method_code,porosity_basis) values
 ('obs-test','1','e1','phi-he','porosity','1','helium_expansion','connected'),
 ('obs-test','1','e1','phi-liq','porosity','1','liquid_saturation','effective');
insert into geolab.measurement_series(dataset_id,version,experiment_id,series_id,property_code,unit_code,method_code,phase,saturation_basis) values
 ('obs-test','1','e2','sw','saturation','1','porous_plate','water','total'),
 ('obs-test','1','e2','so','saturation','1','porous_plate','oil','total'),
 ('obs-test','1','e2','shg','saturation','1','micp','mercury','total');
insert into geolab.measurement_series(dataset_id,version,experiment_id,series_id,property_code,unit_code,method_code,pressure_phase_a,pressure_phase_b,pressure_convention)
values ('obs-test','1','e2','pc','capillary_pressure','Pa','porous_plate','oil','water','nonwetting_minus_wetting');
insert into geolab.measurements(dataset_id,version,experiment_id,series_id,step_id,replicate_index,value,origin) values
 ('obs-test','1','e1','phi-he','t0',0,.22,'synthetic'),
 ('obs-test','1','e1','phi-he','t0',1,.221,'synthetic'),
 ('obs-test','1','e1','phi-he','t1',0,.20,'synthetic'),
 ('obs-test','1','e1','phi-liq','t0',0,.21,'synthetic'),
 ('obs-test','1','e2','sw','t0',0,.3,'synthetic'),
 ('obs-test','1','e2','so','t0',0,.7,'synthetic'),
 ('obs-test','1','e2','pc','t0',0,-500,'synthetic');
do $$ begin
 if (select count(*) from geolab.observations where property_code='porosity')<>4 then raise exception 'repeat loss'; end if;
 if (select effective_condition_set_id from geolab.observations where series_id='phi-he' and step_id='t1')<>'c2' then raise exception 'condition mismatch'; end if;
 begin
 insert into geolab.measurement_series(dataset_id,version,experiment_id,series_id,property_code,unit_code,method_code,saturation_basis)
 values ('obs-test','1','e2','bad','saturation','1','unknown','total');
 raise exception 'missing phase accepted';
 exception when check_violation then null; end;
 begin
 update geolab.measurements set value=1.2 where series_id='sw';
 raise exception 'bad saturation accepted';
 exception when check_violation then null; end;
 begin
 update geolab.measurement_series set unit_code='Pa' where series_id='phi-he';
 raise exception 'populated series changed';
 exception when check_violation then null; end;
 begin
 update geolab.measurements set condition_set_id='c1' where series_id='sw';
 raise exception 'cross experiment condition accepted';
 exception when foreign_key_violation then null; end;
 begin
 update geolab.conditions set unit_code='K' where kind_code='confining_pressure';
 raise exception 'bad condition unit accepted';
 exception when foreign_key_violation then null; end;
end $$;
rollback;
