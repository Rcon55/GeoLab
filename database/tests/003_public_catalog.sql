begin;
do $$ begin
 if not has_table_privilege('anon','public.geolab_published_catalog','SELECT') then
   raise exception 'anon read missing';
 end if;
 if has_table_privilege('anon','public.geolab_published_catalog','INSERT')
 or has_table_privilege('authenticated','public.geolab_published_catalog','UPDATE')
 or has_table_privilege('authenticated','public.geolab_published_catalog','DELETE') then
   raise exception 'unexpected client write';
 end if;
 if has_schema_privilege('anon','geolab','USAGE') or has_schema_privilege('authenticated','geolab','USAGE') then
   raise exception 'private schema exposed';
 end if;
end $$;
insert into geolab.datasets(dataset_id,title,publisher,source_url)
 values ('private-fixture','Private staging fixture','GeoLab','https://example.invalid');
insert into geolab.releases(dataset_id,version) values ('private-fixture','1');
set local role anon;
do $$ begin
 if exists(select 1 from public.geolab_published_catalog) then
   raise exception 'staging leak';
 end if;
 begin
   perform 1 from geolab.samples;
   raise exception 'private samples readable';
 exception when insufficient_privilege then null; end;
 begin
   insert into public.geolab_published_catalog(dataset_id,version,title,publisher,source_url,license_id,license_url,attribution)
     values ('private-fixture','1','Test','Test','https://example.invalid','CC0','https://example.invalid','Test');
   raise exception 'client insert allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
