begin;
do $$
begin
 if not exists (
   select 1 from geolab.releases r
   join public.geolab_published_catalog c using (dataset_id,version)
   where r.dataset_id='mesaverde-2009' and r.version='paired-0.2'
   and r.status='published' and r.rights_review='approved' and r.redistribution_allowed
 ) then raise exception 'Mesaverde preview is not approved for redistribution'; end if;
end $$;
with source_rows(section, ordinal, record) as (
  select 'samples', row_number() over (order by sample_id), to_jsonb(s)
  from public.geolab_browser_samples s where dataset_id='mesaverde-2009' and version='paired-0.2'
  union all
  select 'experiments', row_number() over (order by experiment_id), to_jsonb(e)
  from public.geolab_browser_experiments e where dataset_id='mesaverde-2009' and version='paired-0.2'
  union all
  select 'results', row_number() over (order by experiment_id,series_id,step_id,replicate_index), to_jsonb(r)
  from public.geolab_browser_results r where dataset_id='mesaverde-2009' and version='paired-0.2'
  union all
  select 'conditions', row_number() over (order by experiment_id,condition_set_id,condition_id), to_jsonb(c)
  from public.geolab_browser_conditions c where dataset_id='mesaverde-2009' and version='paired-0.2'
  union all
  select 'fluids', row_number() over (order by experiment_id,condition_set_id,fluid_id), to_jsonb(f)
  from public.geolab_browser_fluids f where dataset_id='mesaverde-2009' and version='paired-0.2'
), pages as (
  select section,((ordinal-1)/500)::integer as page,count(*)::integer as row_count,
         jsonb_agg(record order by ordinal) as records
  from source_rows group by section,((ordinal-1)/500)::integer
  union all
  select section,0,0,'[]'::jsonb
  from unnest(array['samples','experiments','results','conditions','fluids']) as s(section)
  where not exists (select 1 from source_rows r where r.section=s.section)
)
insert into public.geolab_public_dataset_pages(dataset_id,version,section,page,row_count,records)
select 'mesaverde-2009','paired-0.2',section,page,row_count,records from pages;
do $$
begin
 if (select sum(row_count) from public.geolab_public_dataset_pages
   where dataset_id='mesaverde-2009' and version='paired-0.2' and section='results') <> 57943
 then raise exception 'Mesaverde result count differs from reviewed preview'; end if;
end $$;
commit;
