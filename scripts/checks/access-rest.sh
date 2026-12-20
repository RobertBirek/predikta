# Tylko dla efemerycznej bazy i syntetycznych JWT z test-supabase-migrations.sh.
[[ $prefix == predikta-migrations-* && $PREDIKTA_TEST_DIRECT_REST == 1 ]]
docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000101','admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000102','user@example.invalid'),
 ('00000000-0000-4000-8000-000000000103','other@example.invalid');
insert into auth.users(id,email,raw_app_meta_data)
values ('00000000-0000-4000-8000-000000000104','oauth@example.invalid','{"provider":"google"}'),
       ('00000000-0000-4000-8000-000000000105','unconfirmed@example.invalid','{"provider":"email"}');
insert into public.registration_age_attestations(user_id) values
 ('00000000-0000-4000-8000-000000000101'),
 ('00000000-0000-4000-8000-000000000102'),
 ('00000000-0000-4000-8000-000000000103');
set request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values
 ('00000000-0000-4000-8000-000000000101','super_admin') on conflict do nothing;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values (gen_random_uuid(),'00000000-0000-4000-8000-000000000101','totp','verified',now(),now()),
       (gen_random_uuid(),'00000000-0000-4000-8000-000000000102','totp','verified',now(),now());
SQL
TEST_ADMIN_AAL1=$(make_token authenticated 00000000-0000-4000-8000-000000000101 aal1)
TEST_ADMIN_AAL2=$(make_token authenticated 00000000-0000-4000-8000-000000000101 aal2)
TEST_USER_AAL1=$(make_token authenticated 00000000-0000-4000-8000-000000000102 aal1)
TEST_USER_AAL2=$(make_token authenticated 00000000-0000-4000-8000-000000000102 aal2)
TEST_OTHER_AAL2=$(make_token authenticated 00000000-0000-4000-8000-000000000103 aal2)
export TEST_ADMIN_AAL1 TEST_ADMIN_AAL2 TEST_USER_AAL1 TEST_USER_AAL2 TEST_OTHER_AAL2
TEST_SCHEDULED_BACKUP=$(JWT_SECRET="$jwt" python3 deploy/scripts/lib/worker-token.py 00000000-0000-4000-8000-000000000101 "POST /api/backups/create")
TEST_SCHEDULED_FX=$(JWT_SECRET="$jwt" python3 deploy/scripts/lib/worker-token.py 00000000-0000-4000-8000-000000000101 sync_fx_rates)
TEST_UNAUTHORIZED_SYNC=$(JWT_SECRET="$jwt" python3 deploy/scripts/lib/worker-token.py 00000000-0000-4000-8000-000000000102 "POST /api/draws/sync-current")
export TEST_SCHEDULED_BACKUP TEST_SCHEDULED_FX TEST_UNAUTHORIZED_SYNC
TEST_ADMIN_NO_AAL=$(make_token authenticated 00000000-0000-4000-8000-000000000101)
TEST_OAUTH=$(make_token authenticated 00000000-0000-4000-8000-000000000104 aal1)
TEST_EMAIL_NO_AGE=$(make_token authenticated 00000000-0000-4000-8000-000000000105 aal1)
export TEST_ADMIN_NO_AAL TEST_OAUTH TEST_EMAIL_NO_AGE
