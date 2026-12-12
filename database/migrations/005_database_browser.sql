-- Read-only browser views. The private schema stays outside the Data API.
begin;
do $$
declare t text;
begin
 foreach t in array array['datasets','releases','samples','experiments','measurement_series','measurement_steps','measurements','condition_sets','conditions','condition_fluids','source_files'] loop
   execute format('alter table geolab.%I enable row level security',t);
   execute format('grant select on geolab.%I to authenticated',t);
   execute format('create policy geolab_browser_admin_read on geolab.%I for select to authenticated using ((select exists(select 1 from public.geolab_admins a where a.user_id=auth.uid())))',t);
 end loop;
end $$;
grant select on geolab.observations to authenticated;
-- Views are evaluated with caller permissions; no security-definer API.
create view public.geolab_browser_releases with (security_invoker=true) as
select d.dataset_id,r.version,d.title,d.publisher,d.source_url,d.doi,r.status,r.rights_review,
 r.license_id,r.attribution,r.review_notes,r.transform_version,
 (select count(*) from geolab.samples s where (s.dataset_id,s.version)=(r.dataset_id,r.version)) as sample_count,
 (select count(*) from geolab.measurements m where (m.dataset_id,m.version)=(r.dataset_id,r.version)) as result_count
from geolab.datasets d join geolab.releases r using(dataset_id);
create view public.geolab_browser_samples with (security_invoker=true) as
select dataset_id,version,sample_id,original_sample_label,sample_type,well_id,field_id,depth_m,depth_reference,lithology,description,source_file_id,source_locator
from geolab.samples;
create view public.geolab_browser_experiments with (security_invoker=true) as
select dataset_id,version,sample_id,experiment_id,analysis_type,laboratory,instrument_name,instrument_model,performed_on,protocol_reference,sample_preparation,description,source_file_id,source_locator
from geolab.experiments;
create view public.geolab_browser_results with (security_invoker=true) as
select * from geolab.observations;
create view public.geolab_browser_conditions with (security_invoker=true) as
select c.dataset_id,c.version,e.sample_id,c.experiment_id,c.condition_set_id,c.condition_id,c.kind_code,c.unit_code,c.value,c.pressure_reference,c.fluid_id,c.secondary_fluid_id,c.original_value,c.original_unit,c.origin,c.source_file_id,c.source_locator,s.description
from geolab.conditions c join geolab.experiments e using(dataset_id,version,experiment_id)
join geolab.condition_sets s using(dataset_id,version,experiment_id,condition_set_id);
create view public.geolab_browser_fluids with (security_invoker=true) as
select f.dataset_id,f.version,e.sample_id,f.experiment_id,f.condition_set_id,f.fluid_id,f.phase,f.fluid_name,f.wetting_role,f.composition_notes
from geolab.condition_fluids f join geolab.experiments e using(dataset_id,version,experiment_id);
create view public.geolab_browser_sources with (security_invoker=true) as
select dataset_id,version,file_id,original_name,source_url,sha256,size_bytes,retrieved_at,file_license_id,file_rights_review
from geolab.source_files;
do $$
declare v text;
begin
 foreach v in array array['releases','samples','experiments','results','conditions','fluids','sources'] loop
  execute format('revoke all on public.%I from public,anon,authenticated','geolab_browser_'||v);
  execute format('grant select on public.%I to authenticated','geolab_browser_'||v);
 end loop;
end $$;
-- No grant of private schema USAGE; users query public views only.
alter function geolab.validate_series() set search_path='';
alter function geolab.validate_measurement() set search_path='';
alter function geolab.validate_condition() set search_path='';
alter function geolab.protect_series_semantics() set search_path='';
notify pgrst,'reload schema';
commit;
