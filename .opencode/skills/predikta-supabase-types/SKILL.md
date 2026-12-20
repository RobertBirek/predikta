---
name: predikta-supabase-types
description: Stosuj w Predikcie po zmianach schematu Supabase, gdy typ Database nie zawiera tabeli, widoku lub RPC albo TypeScript zgłasza typ never przy zapytaniu.
---

# Typy Supabase z jednorazowej bazy

Źródłem `src/integrations/supabase/types.ts` jest schemat po zastosowaniu migracji repozytorium. Przygotuj zależności npm i cztery obrazy do testu REST według `predikta-migration`. Generator wymaga dodatkowego obrazu `supabase/postgres-meta:v0.96.3`. Sprawdź tag w `scripts/test-supabase-migrations.sh`: skrypt używa `--pull=never`.

```bash
docker image inspect supabase/postgres-meta:v0.96.3 >/dev/null 2>&1 || docker pull supabase/postgres-meta:v0.96.3
```

Jeśli obrazu brakuje i rejestr jest niedostępny, zgłoś blokadę z nazwą i tagiem. Generowanie nie wymaga sekretów instancji, Supabase CLI ani otwartych portów.

1. Sprawdź `git status --short -- src/integrations/supabase/types.ts`. Generator nadpisuje plik **przed testami REST**, więc nawet po błędzie mogą w nim pozostać zmiany. Zachowaj istniejące zmiany, a w razie konfliktu porównaj wynik z osobnej kopii roboczej. Jeśli chcesz najpierw sprawdzić bazę bez zapisu typów, uruchom test jak w CI, z samym `PREDIKTA_TEST_REST=1`. CI nie regeneruje typów ani nie porównuje ich ze schematem.
2. Z katalogu głównego uruchom:

   ```bash
   PREDIKTA_GENERATE_TYPES=1 PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh
   ```

3. Sprawdź kod wyjścia, testy REST i różnice w `Database`. Przykład: `qualified_draw_results` jest widokiem, a `set_mfa_setting` funkcją. Zwróć uwagę na `null`, argumenty RPC i relacje.
4. Uruchom `npm run typecheck` (`tsc -b`), następnie lint, testy i build według `AGENTS.md`.

| Objaw                       | Co sprawdzić                                                           |
| --------------------------- | ---------------------------------------------------------------------- |
| Brak typu                   | Nazwa obiektu, schemat `public`, kolejność migracji i wynik generatora |
| Błąd `never` po regeneracji | Typ klienta, parametry i wynik zapytania w kodzie wywołującym          |

Nie poprawiaj ręcznie wygenerowanych typów ani nie maskuj błędów sygnaturą `[key: string]`. Nie przekazuj hasła w argumentach procesu i nie wycinaj typów z logów diagnostycznych.
