begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000075','provider-admin@example.org');
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000077','provider-editor@example.org');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values('00000000-0000-4000-8000-000000000075','super_admin') on conflict do nothing;
insert into public.user_roles(user_id,role) values('00000000-0000-4000-8000-000000000077','admin') on conflict do nothing;
insert into public.role_permissions(role,permission_id) select 'admin',id from public.permissions where code='ai.providers.manage'
  on conflict do nothing;
insert into public.ai_providers(id,name,provider_type,config,last_connection_error)
values ('00000000-0000-4000-8000-000000000076','legacy','openai_native',
  '{"sync_models":true,"extra_headers":{"X-Private":"synthetic"},"nested":{"key":"synthetic"}}','synthetic-private-diagnostic');
create function pg_temp.block_audit() returns trigger language plpgsql as $$
begin
  if current_setting('test.block_audit',true)='on' then raise check_violation; end if;
  return new;
end $$;
create trigger reject_ai_audit before insert on public.audit_logs for each row execute function pg_temp.block_audit();
set local role service_role;
do $$
declare
  actor uuid:='00000000-0000-4000-8000-000000000075';
  editor uuid:='00000000-0000-4000-8000-000000000077';
  pid uuid;
  change jsonb;
  first_model uuid:=gen_random_uuid();
  second_model uuid:=gen_random_uuid();
  prices jsonb:='[{"unit_type":"input_token","price":3,"currency":"PLN"}]';
begin
  assert (select config='{"sync_models":true}'::jsonb from public.ai_providers_safe where name='legacy'), 'nagłówki w widoku';
  assert not has_column_privilege('authenticated','public.ai_providers','config','select');
  assert not has_column_privilege('authenticated','public.ai_providers','secret_ref','select');
  assert not has_column_privilege('authenticated','public.ai_provider_sync_jobs','error_message','select');
  assert (select coalesce(last_connection_error,'') not like '%synthetic%' from public.ai_providers_safe where name='legacy');
  assert not has_function_privilege('authenticated','public.mutate_ai_provider(uuid,text,uuid,jsonb,text)','execute');
  assert not has_function_privilege('anon','public.mutate_ai_provider(uuid,text,uuid,jsonb,text)','execute');
  assert not has_function_privilege('authenticated','public.log_audit_event_as(uuid,text,text,text,jsonb,text)','execute');
  perform public.log_audit_event_as(actor,'test.ip',_ip_address=>'2001:db8::1');
  assert (select ip_address='2001:db8::1'::inet from public.audit_logs where action='test.ip');
  pid:=public.mutate_ai_provider(actor,'create_provider',null,
    '{"name":"example","provider_type":"openai_native","config":{"budget_monthly_pln":20,"budget_overflow_mode":"block"}}','synthetic-first');
  assert (select hard_limit_enabled and budget_amount_pln=20 from public.ai_provider_budgets where provider_id=pid);
  assert public.has_permission(editor,'ai.providers.manage') and not public.has_permission(editor,'ai.budget.manage');
  foreach change in array array['{"config":{"budget_monthly_pln":0}}'::jsonb,
    '{"config":{"budget_overflow_mode":"warn"}}','{"default_currency":"EUR"}','{"billing_mode":"free"}'] loop
    begin
      perform public.mutate_ai_provider(editor,'update_provider',pid,change,null);
      raise exception 'brak kontroli uprawnienia do budżetu';
    exception when insufficient_privilege then null; end;
  end loop;
  assert (select hard_limit_enabled and budget_amount_pln=20 and currency='USD' from public.ai_provider_budgets where provider_id=pid);
  assert (select billing_mode='metered' from public.ai_providers where id=pid);
  perform public.mutate_ai_provider(actor,'update_provider',pid,'{"config":{"sync_pricing":true},"default_currency":"EUR"}',null);
  assert (select hard_limit_enabled and budget_amount_pln=20 and currency='EUR' from public.ai_provider_budgets where provider_id=pid);
  begin
    perform public.mutate_ai_provider(actor,'update_provider',pid,'{"config":{"extra_headers":{"X-Key":"synthetic"}}}',null);
    raise exception 'zapisano nagłówki';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.mutate_ai_provider(gen_random_uuid(),'delete_provider',pid,'{}',null);
    raise exception 'brak autoryzacji';
  exception when insufficient_privilege then null; end;
  perform set_config('test.block_audit','on',true);
  begin
    perform public.mutate_ai_provider(actor,'update_provider',pid,'{"name":"new","config":{"budget_monthly_pln":50}}',null);
    raise exception 'brak audytu';
  exception when check_violation then null; end;
  begin
    perform public.mutate_ai_provider(actor,'rotate_secret',pid,'{}','synthetic-second');
    raise exception 'brak audytu rotacji';
  exception when check_violation then null; end;
  assert (select name='example' from public.ai_providers where id=pid);
  assert (select hard_limit_enabled and budget_amount_pln=20 from public.ai_provider_budgets where provider_id=pid);
  assert public.get_ai_provider_api_key_for_runtime(pid)='synthetic-first';
  perform set_config('test.block_audit','off',true);
  perform public.mutate_ai_provider(actor,'rotate_secret',pid,'{}','synthetic-second');
  assert public.get_ai_provider_api_key_for_runtime(pid)='synthetic-second';

  assert not has_function_privilege('authenticated','public.replace_ai_model_pricing(uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.replace_ai_model_pricing(uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.reorder_ai_models(uuid,text,uuid[])','execute');
  assert not has_function_privilege('anon','public.reorder_ai_models(uuid,text,uuid[])','execute');
  insert into public.ai_provider_models(provider_id,model_id) values(pid,'a'),(pid,'b');
  insert into public.ai_model_registry(id,provider_id,source_model_id,category,priority)
    values(first_model,pid,'a','rerank',10),(second_model,pid,'b','rerank',20);
  insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,price_pln,fx_rate)
    values(pid,'a','input_token',1,4,4),(pid,'a','output_token',2,8,4);
  begin
    perform public.replace_ai_model_pricing(editor,pid,'a',prices);
    raise exception 'brak uprawnienia do cen';
  exception when insufficient_privilege then null; end;
  begin
    perform public.reorder_ai_models(editor,'rerank',array[second_model,first_model]);
    raise exception 'brak uprawnienia do modeli';
  exception when insufficient_privilege then null; end;
  perform set_config('test.block_audit','on',true);
  begin
    perform public.replace_ai_model_pricing(actor,pid,'a',prices);
    raise exception 'zmieniono ceny bez audytu';
  exception when check_violation then null; end;
  begin
    perform public.reorder_ai_models(actor,'rerank',array[second_model,first_model]);
    raise exception 'zmieniono priorytety bez audytu';
  exception when check_violation then null; end;
  assert (select count(*)=2 and sum(price)=3 from public.ai_model_pricing where provider_id=pid);
  assert (select priority=10 from public.ai_model_registry where id=first_model);
  assert (select priority=20 from public.ai_model_registry where id=second_model);
  perform set_config('test.block_audit','off',true);
  assert public.replace_ai_model_pricing(actor,pid,'a',prices)=1;
  assert (select price=3 and currency='PLN' and price_pln is distinct from 4 and fx_rate is distinct from 4
          from public.ai_model_pricing where provider_id=pid);
  assert public.replace_ai_model_pricing(actor,pid,'a','[]')=0;
  assert not exists(select from public.ai_model_pricing where provider_id=pid);
  assert public.reorder_ai_models(actor,'rerank',array[second_model,first_model])=2;
  assert (select count(*)=2 from public.audit_logs where user_id=actor and action='ai_model_pricing.updated');
  assert (select count(*)=1 from public.audit_logs where user_id=actor and action='ai_model.reordered');
  perform public.mutate_ai_provider(actor,'delete_provider',pid,'{}',null);
  assert not exists(select from public.ai_providers where id=pid);
  assert (select count(*)=4 and bool_and(details::text not like '%synthetic%') from public.audit_logs where entity_id=pid::text);
end $$;
rollback;
