# Normalizacja ACL ról technicznych w restore drill

**Data:** 2026-08-29
**Status:** zatwierdzony kierunek, oczekuje na review specyfikacji

## Problem

Profil `scratch_full_v1` tworzy `database.dump` z `pg_dump --no-owner`. Runner odtwarza go do pustej bazy `predikta_restore_drill` przez `pg_restore --no-owner`. Właścicielem odtworzonych obiektów zostaje `supabase_admin`.

Rola `supabase_auth_admin` w źródłowej bazie korzysta z uprawnień do `auth.users`, które wynikają z własności obiektu. Dump nie zapisuje ich jako jawnego ACL. Po restore verifier słusznie wykrywa brak DML dla tej roli. Ten sam mechanizm dotyczy ról technicznych Storage.

Nie zmieniamy właścicieli na role źródłowe. Ownership dawałby szersze prawa niż wymagane przez drill i wymagałby odtworzenia pełnego modelu ról źródłowych.

## Zakres

Runner doda osobny krok po udanym `post-data` i przed `verify`. Krok uruchomi statyczny plik SQL jako `supabase_admin` w bazie `predikta_restore_drill`.

Skrypt wykona w jednej transakcji:

1. Sprawdzi docelową bazę i marker runu.
2. Ustawi `search_path` na `pg_catalog`.
3. Zweryfikuje istnienie wskazanych ról, schematów i tabel.
4. Potwierdzi przez podpisane dane TOC, że utracone prawa odpowiadają znanemu ownershipowi technicznemu ze źródła. Nieoczekiwany owner, brak wpisu lub niejednoznaczny wpis zatrzyma drill.
5. Nada wyłącznie jawne `USAGE` na wymaganych schematach oraz `SELECT`, `INSERT`, `UPDATE`, `DELETE` na allowliście tabel.
6. Zweryfikuje bezpośrednio nadane prawa i pozostawi właściciela każdego obiektu jako `supabase_admin`.

Lista grantów pozostanie minimalna:

| Rola                     | Schemat   | Tabele                               | Prawa                                           |
| ------------------------ | --------- | ------------------------------------ | ----------------------------------------------- |
| `supabase_auth_admin`    | `auth`    | `auth.users`                         | `USAGE`; `SELECT`, `INSERT`, `UPDATE`, `DELETE` |
| `supabase_storage_admin` | `storage` | `storage.buckets`, `storage.objects` | `USAGE`; `SELECT`, `INSERT`, `UPDATE`, `DELETE` |

Skrypt nie użyje `GRANT ALL`, `PUBLIC`, `ALTER OWNER`, `CREATE ROLE`, membershipów ani praw `TRUNCATE`, `REFERENCES`, `TRIGGER` lub `CREATE`. Nie dotknie aplikacyjnych ACL, `service_role`, `anon`, `authenticated` ani `audit_logs`.

## Kontrakt bezpieczeństwa ACL

Przed nadaniem minimalnej allowlisty bootstrap odrzuca stan, w którym techniczna rola otrzymuje dostęp przez `PUBLIC`, bezpośredni lub przechodni membership, ACL kolumny, `WITH GRANT OPTION` albo poszerzone prawo schematu czy tabeli. Poszerzone prawa obejmują w szczególności `CREATE` na schemacie oraz `TRUNCATE`, `REFERENCES` i `TRIGGER` na tabeli.

Każdy target musi być zwykłą tabelą (`pg_class.relkind = 'r'`) należącą do `supabase_admin`. Widok, sekwencja lub inny typ relacji nie może zostać znormalizowany. Po grantach kontrola wymaga wyłącznie bezpośredniego, niegrantowalnego `USAGE` oraz dokładnego DML z allowlisty.

Verifier zaczyna transakcję od `SET LOCAL search_path = pg_catalog`, potwierdza, że `pgcrypto` znajduje się w schemacie `extensions`, a hashe oblicza wyłącznie przez `extensions.digest`. Dzięki temu nie ufa obiektom podmienionym przez schemat lub search path.

## Przepływ i błędy

1. Runner tworzy prywatną listę TOC oraz wykonuje obecne fazy `pre-data`, bootstrap GraphQL, odroczony ACL, `data` i `post-data`.
2. Helper parsera TOC przekazuje do skryptu wyłącznie ograniczoną, statycznie walidowaną informację o oczekiwanym właścicielu dla trzech tabel. Nie przekazuje ścieżek, SQL ani danych backupu.
3. Błąd TOC, brak roli, brak tabeli, niezgodny owner lub niepowodzenie grantu kończy etap `technical_acl` kodem allowlisty. Runner nie uruchamia verifiera.
4. Wrapper zachowuje obecny lifecycle: cleanup całego scratch poprzedza terminalny audit. Raport nadal deklaruje `services_tested=false`, `storage_files_restored=false` i `vault_decryption_tested=false`.

## Weryfikacja

Testy pokryją przypadek, w którym źródłowa rola techniczna ma tylko prawa właściciela, a `--no-owner` usuwa ich efektywny dostęp. Po kroku normalizacji verifier musi przejść dla pełnego DML i `USAGE`, przy zachowanym ownerze `supabase_admin`.

Macierz behawioralna obejmuje akceptację dokładnych grantów oraz osobne odrzucenia z literalnym tokenem SQL dla: `PUBLIC`, membershipu bezpośredniego lub przechodniego, ACL kolumny, grant option, `TRUNCATE`, `REFERENCES`, `TRIGGER`, `CREATE` na schemacie i relkind innego niż `r`. Testy utrzymają istniejące kontrole RLS, triggerów ostatniego `super_admin`, aktywnej metody logowania oraz zakazu `INSERT` do `audit_logs` dla `anon` i `authenticated`.

Harness behawioralny używa wyłącznie wcześniej obecnego lokalnego obrazu PostgreSQL rozwiązanego jednorazowo do niezmiennego image ID. Uruchamia kontener z `--pull=never`, bez egressu (`--network none`) oraz z limitami CPU, pamięci i PID. Każdy wariant tworzy świeżą, jednorazową bazę; globalne membershipy są explicite odwoływane w `finally` przed następnym wariantem. Brak lokalnego obrazu oznacza jawne pominięcie testu, nigdy pobranie obrazu. Harness nie przekazuje sekretów ani produkcyjnych DSN.

## Granice

Zmiana testuje wyłącznie kontrakt PostgreSQL i flagi raportu usług. Nie uruchamia usług Auth, Storage ani Realtime, nie odtwarza plików Storage i nie odszyfrowuje Vault.
