---
name: predikta-migration
description: Stosuj w Predikcie przy zmianie tabel, widoków, funkcji RPC, polityk RLS, uprawnień, triggerów lub seedów, a także przy błędzie kolejności albo sumy kontrolnej migracji.
---

# Migracje Supabase w Predikcie

`deploy/scripts/lib/migration-sql.sh` obejmuje zmianę schematu i wpis w `supabase_migrations.schema_migrations` jedną transakcją. Wersja to nazwa pliku bez `.sql`. Zmiana zapisanej sumy SHA-256 zatrzymuje wykonanie. Poprawkę dostarcz w kolejnej migracji.

## Zmiana

1. Sprawdź najnowsze pliki `supabase/migrations/`, w tym nieśledzone. Wybierz późniejszy, unikalny `YYYYMMDDHHMMSS_opis.sql` (UTC, `snake_case`). Zwykle pomiń zewnętrzne `BEGIN` i `COMMIT`. Prefiks `expand_` oznacza osobny tryb wydania; sprawdź `deploy/scripts/lib/web_release.py`.
2. Najpierw odtwórz błąd w `scripts/checks/*.sql` na syntetycznych rekordach, w transakcji zakończonej `rollback`. Sprawdź odmowę i sukces. Dodaj przypadek REST w `src/test/integration/`, gdy ważne są role, publiczne kolumny lub wywołania RPC.
3. Włącz RLS na nowej tabeli i nadaj minimalne uprawnienia. Widoki domyślnie twórz z `security_invoker=true`. Uzasadnij każde podniesienie uprawnień; dla `SECURITY DEFINER` ustaw bezpieczny `search_path`, kwalifikuj nazwy, ogranicz `EXECUTE` i sprawdź aktora. Zastosuj `predikta-security-check`.

## Odbiór lokalny

Na czystym Linuksie przygotuj Git, Bash, Node 22 z npm, Docker, Python 3, OpenSSL i curl. W katalogu głównym zainstaluj zależności przez `npm ci --legacy-peer-deps`. Test REST łączy się z hosta bezpośrednio z IP kontenera PostgREST w sieci Docker.

Skrypt uruchamia kontenery z `--pull=never`. Przygotuj obrazy z kroku „Verify Supabase migrations and PostgREST permissions” w `.github/workflows/ci.yml`. Porównaj wersje z aktualnym `scripts/test-supabase-migrations.sh`:

```bash
for image in supabase/postgres:15.8.1.085 supabase/gotrue:v2.186.0 supabase/storage-api:v1.48.26 postgrest/postgrest:v14.8; do
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image" || exit 1
done
```

W środowisku bez dostępu do rejestru zgłoś brakujące obrazy. Dla generowania typów przygotuj też obraz z `predikta-supabase-types`. Następnie sprawdź migracje i REST:

```bash
PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh
```

Skrypt tworzy jednorazową sieć i bazę bez portów hosta ani `deploy/.env`. Sprawdź liczbę zastosowanych wersji, wynik SQL, testy REST i kod wyjścia.

| Zmiana                             | Uzupełnienie                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Schemat i kontrakty                | `DB_SCHEMA.md`, w razie potrzeby `API.md` oraz `predikta-supabase-types`                                      |
| Funkcje harmonogramu i prywatności | `bash scripts/test-postgres.sh` (lokalnie domyślnie wymaga `postgres:16-alpine`)                              |
| Zapis na trwałej instancji         | `deploy/scripts/apply-migrations.sh` wyłącznie po zleceniu dla wskazanego celu i sprawdzeniu zgodności wersji |

Test z `service_role` nie potwierdza działania RLS użytkownika. Nie skracaj odbioru do sprawdzenia, że migracja nie zgłosiła błędu składni.
