begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000075','provider-admin@example.org');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values('00000000-0000-4000-8000-000000000075','super_admin') on conflict do nothing;

create function pg_temp.sync_failure() returns trigger language plpgsql as $$
begin
  if current_setting('test.fail_at',true)=tg_table_name then
    assert exists(select from public.ai_model_pricing where model_id='sync-test' and price=7);
    raise exception 'injected' using errcode='P9999';
  end if;
  return new;
end $$;
create trigger inject_state before update of last_pricing_sync_at on public.ai_providers
for each row execute function pg_temp.sync_failure();
create trigger inject_audit before insert on public.audit_logs for each row
when (new.action='ai_provider.pricing_synced') execute function pg_temp.sync_failure();

set local role service_role;
do $$
declare
  actor uuid:='00000000-0000-4000-8000-000000000075';
  provider uuid:=gen_random_uuid(); job uuid:=gen_random_uuid();
  prices jsonb:='[{"model_id":"sync-test","unit_type":"input_token","price":7,"currency":"USD"},
    {"model_id":"sync-test","unit_type":"output_token","price":9,"currency":"USD"}]';
  fail_at text; original jsonb; result jsonb;
begin
  insert into public.ai_providers(id,name,provider_type) values(provider,'test','openai_native');
  insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,currency)
    values(provider,'sync-test','input_token',1,'USD');
  select to_jsonb(p) into original from public.ai_model_pricing p where provider_id=provider;
  insert into public.ai_provider_sync_jobs(id,provider_id,created_by,job_type,status)
    values(job,provider,actor,'sync_pricing','running');
  foreach fail_at in array array['ai_providers','audit_logs'] loop
    perform set_config('test.fail_at',fail_at,true);
    begin
      perform public.commit_ai_pricing_sync(actor,provider,job,prices,'test');
      raise exception 'missing failure %',fail_at;
    exception when sqlstate 'P9999' then null;
    end;
    assert (select to_jsonb(p)=original from public.ai_model_pricing p where provider_id=provider);
    assert (select last_pricing_sync_at is null from public.ai_providers where id=provider);
    assert (select status='running' and finished_at is null from public.ai_provider_sync_jobs where id=job);
    assert not exists(select from public.audit_logs where entity_id=provider::text and action='ai_provider.pricing_synced');
  end loop;
  perform set_config('test.fail_at','',true);
  result:=public.commit_ai_pricing_sync(actor,provider,job,prices,'test');
  assert result @> '{"success":true,"pricing_added":1,"pricing_updated":1}';
  assert public.commit_ai_pricing_sync(actor,provider,job,prices,'test')=result;
  assert (select count(*)=2 and sum(price)=16 from public.ai_model_pricing where provider_id=provider);
  assert (select last_pricing_sync_at is not null from public.ai_providers where id=provider);
  assert (select status='success' and finished_at is not null from public.ai_provider_sync_jobs where id=job);
  assert (select count(*)=1 from public.audit_logs where entity_id=provider::text and action='ai_provider.pricing_synced');
end $$;
rollback;
