begin;
insert into auth.users values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.geolab_admins(user_id) values ('11111111-1111-4111-8111-111111111111');
insert into geolab.datasets(dataset_id,title,publisher,source_url) values ('browser-test','Synthetic','GeoLab','https://example.invalid');
insert into geolab.releases(dataset_id,version) values ('browser-test','1');
insert into geolab.samples(dataset_id,version,sample_id,origin) values ('browser-test','1','s1','synthetic');
insert into geolab.experiments(dataset_id,version,experiment_id,sample_id,analysis_type,origin) values ('browser-test','1','e1','s1','RCA','synthetic');
insert into geolab.measurement_steps(dataset_id,version,experiment_id,step_id,step_index) values ('browser-test','1','e1','t0',0);
insert into geolab.measurement_series(dataset_id,version,experiment_id,series_id,property_code,unit_code,method_code,porosity_basis) values ('browser-test','1','e1','phi','porosity','1','helium_expansion','connected');
insert into geolab.measurements(dataset_id,version,experiment_id,series_id,step_id,value,origin) values ('browser-test','1','e1','phi','t0',0.2,'synthetic');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select sample_count from public.geolab_browser_releases where dataset_id='browser-test') is distinct from 1::bigint then raise exception 'admin release read failed'; end if;
 if (select count(*) from public.geolab_browser_results where dataset_id='browser-test')<>1 then raise exception 'admin result read failed'; end if;
 if has_schema_privilege('authenticated','geolab','USAGE') then raise exception 'private schema usage granted'; end if;
 begin update public.geolab_browser_samples set sample_id='changed'; raise exception 'admin write allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if exists(select 1 from public.geolab_browser_releases) or exists(select 1 from public.geolab_browser_samples) or exists(select 1 from public.geolab_browser_results) then raise exception 'nonadmin leak'; end if;
end $$;
set local role anon;
do $$ begin
 begin perform 1 from public.geolab_browser_releases; raise exception 'anon read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
