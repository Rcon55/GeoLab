begin;
insert into auth.users values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.geolab_admins(user_id) values ('11111111-1111-4111-8111-111111111111');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.geolab_intake(intake_id,title,publisher,source_url,license_id,license_url,attribution,rights_notes,retention_confirmed)
values ('33333333-3333-4333-8333-333333333333','Synthetic','GeoLab','https://example.invalid','CC0','https://example.invalid','Synthetic','CI only',true);
insert into public.geolab_intake_files(file_id,intake_id,original_name,sha256,size_bytes)
values ('44444444-4444-4444-8444-444444444444','33333333-3333-4333-8333-333333333333','demo.csv',repeat('a',64),42);
insert into storage.objects(bucket_id,name) select 'raw-datasets',object_key from public.geolab_intake_files;
do $$ begin
 if (select count(*) from storage.objects)<>1 then raise exception 'admin cannot read own object'; end if;
 begin insert into storage.objects(bucket_id,name) values('processed-datasets','wrong'); raise exception 'wrong bucket allowed'; exception when insufficient_privilege then null; end;
 begin insert into storage.objects(bucket_id,name) values('raw-datasets','unreserved'); raise exception 'unreserved object allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if exists(select 1 from public.geolab_intake) or exists(select 1 from public.geolab_intake_files) or exists(select 1 from storage.objects) then raise exception 'nonadmin read leak'; end if;
 begin insert into public.geolab_admins(user_id) values('22222222-2222-4222-8222-222222222222'); raise exception 'self escalation'; exception when insufficient_privilege then null; end;
 begin insert into public.geolab_intake(title,publisher,source_url,license_id,license_url,attribution,rights_notes,retention_confirmed) values('bad','bad','https://example.invalid','CC0','https://example.invalid','bad','bad',true); raise exception 'nonadmin write allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
