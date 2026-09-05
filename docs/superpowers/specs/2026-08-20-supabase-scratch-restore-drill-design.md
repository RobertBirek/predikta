# Scratch Supabase restore drill

**Data:** 2026-08-20
**Status:** do weryfikacji

## Cel

Restore drill ma sprawdzać odtwarzalność backupu aplikacyjnego w prywatnej instancji Supabase/Postgres. Nie może używać produkcyjnej bazy, jej wolumenów ani publicznych portów.

## Architektura

Profil Compose `restore-drill` uruchamia oddzielny Postgres scratch z tym samym obrazem, rolami i skryptami inicjalizacji Supabase co usługa `db`. Usługa dostaje własny, tymczasowy wolumen i istnieje wyłącznie podczas drillu.

Worker czeka na healthcheck scratch DB. Pobiera i weryfikuje zaszyfrowany backup, odtwarza `schema.sql` i `data.sql` do scratch DB, a potem sprawdza wymagane schematy i liczniki. Worker nie wykonuje `roles.sql`; role klastra zapewnia inicjalizacja scratch Supabase.

## Izolacja i bezpieczeństwo

- Scratch DB nie publikuje portów i należy tylko do prywatnej sieci projektu scratch.
- Worker dostaje drugą, prywatną sieć audytową współdzieloną wyłącznie z `admincore-api`; używa jej tylko do raportu drillu.
- Scratch DB nie montuje `DATA_ROOT`, runtime config, storage produkcji ani katalogu backupów.
- Worker dostaje wyłącznie klucze S3, klucze backupu, token raportu oraz scratch DSN.
- Token raportu trafia tylko do workera i `admincore-api`.
- Worker zapisuje systemowy audit przez backendową ścieżkę.
- `trap` usuwa odszyfrowane pliki i zatrzymuje scratch zasoby po sukcesie, błędzie albo sygnale.

## Przebieg

1. Operator uruchamia drill tylko z `RESTORE_DRILL_ENABLED=true`.
2. Compose uruchamia scratch Supabase i czeka na healthcheck.
3. Worker pobiera najnowszy backup S3, weryfikuje HMAC oraz checksumy.
4. Worker odtwarza dump do scratch DSN, porównuje schematy i liczniki.
5. Worker raportuje sukces albo błąd bez danych SQL, dumpu i sekretów.
6. Compose usuwa scratch wolumen, a worker usuwa plaintexty.

## Testy

- Testy Compose potwierdzają brak portów, brak produkcyjnych mountów i prywatną sieć scratch DB.
- Testy workerów potwierdzają użycie wyłącznie scratch DSN oraz pominięcie `roles.sql`.
- Kontrolowany drill potwierdza audit, brak scratch DB i brak plaintextów po zakończeniu.

## Poza zakresem

- Restore do produkcyjnej bazy.
- Udostępnienie scratch Supabase w sieci publicznej.
- Odtworzenie ról klastra z backupu aplikacyjnego.
