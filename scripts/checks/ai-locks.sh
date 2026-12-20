# Executed inside the disposable migration container only.
set -euo pipefail
export PGOPTIONS="-c plpgsql.check_asserts=on -c statement_timeout=12000 -c lock_timeout=8000"
sql() { psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
actor=00000000-0000-4000-8000-000000000875
sql <<SQL
insert into auth.users(id,email) values ('$actor','lock-admin@example.org');
set request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values('$actor','super_admin') on conflict do nothing;
SQL
for first in edit lab; do
  provider=$(sql -c 'select gen_random_uuid()')
  sql <<SQL
insert into ai_providers(id,name,provider_type) values ('$provider','lock-$first','openai_native');
insert into ai_provider_budgets(provider_id,period,currency,budget_amount_pln,hard_limit_enabled) values ('$provider','monthly','PLN',10,true);
insert into ai_provider_models(provider_id,model_id) values ('$provider','m');
insert into ai_model_pricing(provider_id,model_id,unit_type,price,currency)
values ('$provider','m','input_token',10000,'PLN'),('$provider','m','output_token',10000,'PLN');
SQL
  edit="select mutate_ai_provider('$actor','update_provider','$provider','{\"config\":{\"budget_monthly_pln\":9}}',null);"
  lab="select reserve_lab_attempt('$provider','m','lab_daily',null,799,1);"
  before="$lab" after="" second="$edit"
  if [[ $first == edit ]]; then
    # Pause the editor immediately after its first transaction lock.
    before="select pg_advisory_xact_lock(hashtextextended('$provider',73));"
    after="$edit" second="$lab"
  fi
  sql <<SQL &
begin;
set local request.jwt.claim.role='service_role';
set local role service_role;
$before
do \$\$ begin
  loop
    exit when exists(select from pg_locks where locktype='advisory' and not granted and pg_backend_pid()=any(pg_blocking_pids(pid)));
    perform pg_sleep(0.02);
  end loop;
end \$\$;
$after
commit;
SQL
  pid=$!
  sql <<SQL
begin;
do \$\$ begin
  loop
    exit when exists(select from pg_locks where locktype='advisory' and granted and pid<>pg_backend_pid());
    perform pg_sleep(0.02);
  end loop;
end \$\$;
set local request.jwt.claim.role='service_role';
set local role service_role;
$second
commit;
SQL
  wait "$pid"
  sql <<SQL
do \$\$ begin
  assert (select budget_amount_pln=9 and hard_limit_enabled from ai_provider_budgets where provider_id='$provider');
  assert reserve_lab_attempt('$provider','m','lab_daily',null,149,1)->>'error'='quota_exceeded';
  assert (select count(*)=1 and sum(reserved)=8 from ai_attempts where provider_id='$provider');
  assert not exists(select from ai_model_usage where provider_id='$provider');
end \$\$;
SQL
  echo "AI locks $first first: both committed, limit 9, held 8 once, usage 0, rejected 1.50"
done
