# Trust root i cleanup restore drillu

**Data:** 2026-09-01
**Status:** zatwierdzony projekt

## Cel

Restore drill nie wykonuje kodu z checkoutu przed weryfikacją minimalnego trust root, nie pozostawia dostępu do chronionych obiektów dla nieallowlistowanych ról login i nie raportuje sukcesu cleanupu przy pozostałych zasobach runu.

## Trust root

`run-restore-drill.sh` zawiera mały, inline’owy verifier Bash. Przed `source backup-health.sh` i przed uruchomieniem Node sprawdza z deskryptorami bez symlinków i hardlinków właściciela, tryb, rozmiar oraz SHA-256 dwóch plików: `backup-health.sh` i `restore-drill-bundle-verify.mjs`. Stałe hashe są wersjonowane w wrapperze.

Po potwierdzeniu trust root uruchamia bundle verifier dla reszty allowlisty. Błąd trust root kończy run przed odczytem `deploy/.env`, przed Compose, audytem i jakimkolwiek `source` kodu z checkoutu.

## ACL ról login

Shared verifier ma stałą allowlistę system-control: `postgres`, `authenticator` i `supabase_admin`. Te role są wymagane przez Supabase: `postgres` zachowuje systemowe membershipy, a `authenticator` jest członkiem `anon`, `authenticated` i `service_role`. Nie są one technicznymi odbiorcami ACL normalizowanymi przez drill.

Role techniczne `supabase_auth_admin` i `supabase_storage_admin` pozostają objęte ścisłym kontraktem: pierwsza otrzymuje wyłącznie `USAGE` na `auth` i DML na `auth.users`, druga wyłącznie `USAGE` na `storage` i DML na `storage.buckets` oraz `storage.objects`. Nie mogą być właścicielem chronionych obiektów ani `SUPERUSER`; ich jedyną dozwoloną krawędzią membership jest `supabase_storage_admin -> authenticator`, zgodna z Supabase i bez dziedziczenia (`NOINHERIT`).

Dla każdego pozostałego `rolcanlogin` verifier odrzuca efektywny dostęp do `auth.users`, `storage.buckets`, `storage.objects`, `auth` i `storage`, także przez oba kierunki membership, `PUBLIC`, kolumnowe ACL, predefined roles oraz ownership lub `rolsuper`. Sprawdza prawa przez `has_schema_privilege`, `has_table_privilege` i `has_any_column_privilege`; każde takie naruszenie zwraca dokładnie `restore_drill_technical_acl_unexpected_login_access`, bez nazwy roli ani obiektu. Rola login bez dostępu pozostaje dozwolona.

Bootstrap uruchamia shared verifier przed i po minimalnych grantach. Token błędu pozostaje stały i nie zawiera nazwy roli ani obiektu.

## CI i cleanup

Test trust bundle tworzy root-owned fixture w izolowanym kontenerze. CI nie wykonuje `chown` na checkoutcie ani kodu PR jako root. Fixture pozostaje readonly dla testowanego procesu.

Finalizer obejmuje `STATIC_COMPOSE_ENV_FILE` i wolumen probe. Przed terminalnym audytem wywołuje pełne `assert_no_instance_resources`; brak któregokolwiek zasobu jest błędem cleanupu i utrzymuje marker outboxa.

Harness zapisuje ID kontenera zaraz po `docker run`, a zagnieżdżony `finally` usuwa wyłącznie zweryfikowany kontener niezależnie od błędu inspekcji lub asercji.
