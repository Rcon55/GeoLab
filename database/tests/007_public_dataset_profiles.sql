begin;
insert into geolab.datasets(dataset_id,title,publisher,source_url)
 values ('profile-fixture','Synthetic','GeoLab','https://example.invalid');
insert into geolab.releases(dataset_id,version) values ('profile-fixture','listed'),('profile-fixture','withdrawn');
insert into public.geolab_published_catalog(dataset_id,version,title,publisher,source_url,license_id,license_url,attribution)
 select 'profile-fixture',v,'Synthetic','GeoLab','https://example.invalid','CC0','https://example.invalid','GeoLab'
 from unnest(array['listed','withdrawn']) as v;
insert into public.geolab_public_dataset_profiles(dataset_id,version,profile)
 select 'profile-fixture',v,jsonb_build_object('release',jsonb_build_object('datasetId','profile-fixture','version',v))
 from unnest(array['listed','withdrawn']) as v;
do $$ begin
 begin
  update public.geolab_public_dataset_profiles set profile='{"release":{"datasetId":"other","version":"listed"}}' where version='listed';
  raise exception 'profile of another release accepted';
 exception when check_violation then null; end;
 begin
  update public.geolab_public_dataset_profiles set card='{}' where version='listed';
  raise exception 'card without release accepted';
 exception when check_violation then null; end;
end $$;
set local role anon;
do $$ begin
 if (select count(*) from public.geolab_public_dataset_profiles)<>2 then raise exception 'anon read failed'; end if;
 begin
  update public.geolab_public_dataset_profiles set card=null;
  raise exception 'client write allowed';
 exception when insufficient_privilege then null; end;
 begin
  delete from public.geolab_public_dataset_profiles;
  raise exception 'client delete allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.geolab_published_catalog where dataset_id='profile-fixture' and version='withdrawn';
set local role anon;
do $$ begin
 if (select array_agg(version) from public.geolab_public_dataset_profiles) is distinct from array['listed'] then
  raise exception 'withdrawn profile visible';
 end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin
  insert into public.geolab_public_dataset_profiles(dataset_id,version,profile) values ('profile-fixture','new','{}');
  raise exception 'authenticated insert allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
