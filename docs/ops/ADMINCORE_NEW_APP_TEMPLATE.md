<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_NEW_APP_TEMPLATE.md

## Cel

Opisać, jak utworzyć nową aplikację na bazie AdminCore bez kopiowania przypadkowego stanu produkcyjnego oryginału.

## Zasada bazowa

Nowa aplikacja startuje z wersjonowanego core, manifestu instancji i własnego zestawu danych, sekretów, domen i storage.

## Zalecany flow v1

### Krok 1 - przygotuj checkout core

Pobierz repo lub release odpowiadający wybranej wersji AdminCore.

### Krok 2 - utwórz manifest instancji

Skopiuj `instances/example.instance.yaml` do `instances/<app-slug>.instance.yaml` i uzupełnij:

- `app.slug`
- `app.name`
- `app.baseUrl`
- `supabase.baseUrl`
- `supabase.projectId`
- `deploy.composeProjectName`
- `deploy.dataRoot`

### Krok 3 - uruchom factory

```bash
npm run instance:provision -- --manifest instances/<app-slug>.instance.yaml
```

### Krok 4 - sprawdź wynik

Sprawdź, czy nowa instancja ma:
- pełny admin,
- pusty public/business,
- osobny `DATA_ROOT`,
- osobne sekrety,
- poprawne URL-e i porty.

## Co factory tworzy

- `deploy/.env`
- katalogi danych
- sekrety runtime
- stack Docker Compose
- migracje
- bootstrap status
- smoke validation

## Co pozostaje osobne

- `.env`
- `COMPOSE_PROJECT_NAME`
- `DATA_ROOT`
- backupy
- domeny
- SMTP i OAuth sekrety

## Bezpieczeństwo

- nie wolno współdzielić produkcyjnych sekretów,
- `SUPABASE_SERVICE_ROLE_KEY` zostaje po stronie serwera,
- factory nie tworzy repo GitHub ani nie importuje repo biznesowego.

## Checklist startowa

- czy `.env` nie trafił do commita
- czy backupy zapisują się do katalogu tej instancji
- czy storage działa i nie współdzieli plików z oryginałem
- czy `APP_BASE_URL` i `VITE_SUPABASE_URL` wskazują na tę instancję
- czy smoke test przechodzi
