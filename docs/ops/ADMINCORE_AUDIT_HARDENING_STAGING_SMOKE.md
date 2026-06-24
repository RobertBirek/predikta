<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# AdminCore Audit Hardening Staging Smoke

Cel: szybka walidacja, ze audyt dla operacji administracyjnych idzie przez backend/DB
i nie da sie go falszowac przez `log_audit_event` z UI.

## 1) Prerequisites

W katalogu `app/`:

```bash
./deploy/scripts/apply-migrations.sh
./deploy/scripts/smoke-test.sh
```

## 2) Kontrola triggerow (brak duplikatow)

W katalogu `app/deploy/`:

```bash
docker compose --env-file .env -f compose.yaml exec -T db \
  psql -U postgres -d postgres -At -F '|' -c "
    select n.nspname||'.'||c.relname as tbl, p.proname as fn, t.tgtype, count(*)
    from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    join pg_proc p on p.oid=t.tgfoid
    where not t.tgisinternal
    group by 1,2,3
    having count(*)>1
    order by count(*) desc,1;
  "
```

Oczekiwane: brak wierszy.

## 3) Smoke operacji audytowanych

Wykonaj jako admin/super_admin:

- zmiane `system_modules.is_enabled` (toggle i rollback),
- zmiane mapowania `role_permissions` (remove/add),
- test dispatch webhooka (`dispatch-webhook`) i usuniecie webhooka.

Nastepnie sprawdz `audit_logs` dla aktora:

```sql
select action, count(*)
from public.audit_logs
where user_id = '<ACTOR_UUID>'::uuid
  and created_at > now() - interval '30 minutes'
  and action in (
    'system_module.updated',
    'permission.granted',
    'permission.removed',
    'webhook.test_dispatched'
  )
group by action
order by action;
```

Oczekiwane: po jednym wpisie na akcje (bez duplikatow z triggerow).

## 4) Negatywne testy RPC `log_audit_event`

Powinny byc odrzucone:

- `_action='settings.updated'` (nie jest dozwolone z authenticated RPC),
- `_action='user.logout'` z `entity_id` innego uzytkownika.

Oczekiwane: HTTP 400 i komunikat z `P0001`.

## 5) Cleanup po smoke

- usun webhooki testowe,
- usun tymczasowe konto smoke,
- wyczysc jego wpisy `audit_logs`.
