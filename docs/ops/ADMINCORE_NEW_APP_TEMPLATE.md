# ADMINCORE_NEW_APP_TEMPLATE.md

## Cel

Opisać, jak utworzyć nową aplikację na bazie AdminCore bez kopiowania przypadkowego stanu produkcyjnego oryginału.

## Zasada bazowa

Nowa aplikacja startuje z wersjonowanego core i własnego zestawu danych, sekretów, domen i storage.

## Krok 1 - przygotuj checkout core

Pobierz repo lub release odpowiadający wybranej wersji AdminCore.

## Krok 2 - utwórz instancję deploy

```bash
cd deploy
cp .env.template .env
./scripts/generate-secrets.sh
./scripts/init-instance.sh
```

## Krok 3 - ustaw identyfikację aplikacji

Uzupełnij w `.env`:

- `COMPOSE_PROJECT_NAME`
- `PROJECT_SLUG`
- `APP_BASE_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PROJECT_ID`

## Krok 4 - ustaw domeny i porty

- `APP_BASE_URL` - domena panelu
- `VITE_SUPABASE_URL` - domena/publiczny endpoint gatewaya Supabase
- `WEB_PORT`, `KONG_PORT`, opcjonalnie `STUDIO_PORT`, `META_PORT`

## Krok 5 - ustaw storage i DB

### Domyślnie

- osobny katalog `DATA_ROOT`
- osobna baza danych i osobny storage tej instancji

### Dla izolacji nowej aplikacji

upewnij się, że nie współdzielisz:

- `volumes/postgres`
- `volumes/storage`
- `volumes/runtime-config`
- `volumes/backups`

## Krok 6 - ustaw SMTP i OAuth

W `.env` ustaw:

- `SMTP_*`
- `GOTRUE_EXTERNAL_GOOGLE_ENABLED`
- `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID`
- `GOTRUE_EXTERNAL_GOOGLE_SECRET`

## Krok 7 - uruchom stack

```bash
docker compose --env-file .env up -d --build
./scripts/apply-migrations.sh
./scripts/smoke-test.sh
```

## Krok 8 - pierwszy bootstrap

Po starcie przejdź do aplikacji i wykonaj setup wizard.

Tryby inicjalizacji:

- `seed_default`
- `attach_existing`
- `restore_backup`

## Jak oddzielić nową aplikację od oryginalnego AdminCore

### Musi być osobne

- `.env`
- `COMPOSE_PROJECT_NAME`
- katalog danych `DATA_ROOT`
- backupi
- domeny
- SMTP i OAuth sekrety

### Nie wolno współdzielić produkcyjnych sekretów

- `JWT_SECRET`
- `SERVICE_ROLE_KEY`
- `POSTGRES_PASSWORD`
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`
- hasła SMTP
- sekrety OAuth

## Checklist startowa

- czy `.env` nie trafił do commita
- czy backupy zapisują się do katalogu tej instancji
- czy storage działa i nie współdzieli plików z oryginałem
- czy `APP_BASE_URL` i `VITE_SUPABASE_URL` wskazują na tę instancję
- czy smoke test przechodzi
