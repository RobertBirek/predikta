# ADMINCORE_INSTANCE_VPS_RUNBOOK.md

## Cel

Uruchomić nową, odseparowaną instancję AdminCore na innym VPS jako pełny admin + pusty public/business.

## Założenie v1

- jeden checkout `admincore` = jedna instancja aplikacji,
- factory działa lokalnie na docelowym VPS,
- nie importujemy repo biznesowego i nie tworzymy repo GitHub w tym flow,
- manifest instancji jest źródłem prawdy dla topologii i identyfikacji.

## Wymagania na VPS

- `git`
- `docker`
- `docker compose`
- `node 22+`
- wolne porty lub reverse proxy
- DNS / domeny gotowe do wskazania na VPS

## Krok 1 - pobierz checkout

```bash
git clone <repo> admincore
cd admincore
npm ci --legacy-peer-deps
```

## Krok 2 - przygotuj manifest instancji

```bash
cp instances/example.instance.yaml instances/<app-slug>.instance.yaml
```

Uzupełnij co najmniej:

- `app.slug`
- `app.name`
- `app.baseUrl`
- `supabase.baseUrl`
- `supabase.projectId`
- `deploy.composeProjectName`
- `deploy.dataRoot`

## Krok 3 - uruchom factory

```bash
npm run instance:provision -- --manifest instances/<app-slug>.instance.yaml
```

## Krok 4 - sprawdź wynik

Potwierdź, że:

- `deploy/.env` został wyrenderowany,
- sekrety zostały wygenerowane,
- stack Docker Compose działa,
- migracje przeszły,
- `/api/bootstrap/status` odpowiada,
- aplikacja ma pełny admin i pusty public/business.

## Co jest osobne dla każdej instancji

- `.env`
- `COMPOSE_PROJECT_NAME`
- `DATA_ROOT`
- backupy
- domeny
- SMTP i OAuth sekrety

## Checklista po uruchomieniu

- czy `.env` nie trafił do commita,
- czy backupy zapisują się do katalogu tej instancji,
- czy storage nie współdzieli plików z inną instancją,
- czy `APP_BASE_URL` i `VITE_SUPABASE_URL` wskazują na ten VPS,
- czy smoke test przechodzi.
