<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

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
- `docker` + `docker compose`
- `node 22+`
- `openssl` — generowanie certyfikatów i sekretów
- `python3` — generowanie JWT i smoke test
- `curl` — smoke test
- `coreutils` (m.in. `sort`, `sed`, `grep`)
- wolne porty na host (domyślnie: 8080, 8000, 3000, 8081) lub reverse proxy
- DNS / domeny gotowe do wskazania na VPS

**Uwaga:** Jeśli używasz profilu `proxy` (domyślna sieć Docker o nazwie `proxy`), musisz ją utworzyć przed provisioningiem:

```bash
docker network inspect proxy >/dev/null 2>&1 || docker network create proxy
```

## Kolejność przed provisioningiem

1. **DNS** — rekordy A/AAAA wskazujące domeny na IP VPS
2. **Sieć proxy** — jeśli używasz reverse proxy, utwórz sieć `proxy` i skonfiguruj hosty
3. **TLS** — certyfikaty SSL dla domen aplikacji i Supabase
4. **Provisioning** — uruchom factory

Bez DNS i TLS smoke test nie przejdzie, bo używa publicznych URL-i z manifestu.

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

### Opcjonalne flagi

- `--dry-run` — renderuje `.env` bez uruchamiania instancji (bezpieczny podgląd)
- `--skip-smoke` — pomija smoke test (np. gdy DNS/TLS jeszcze nie gotowe)

## Krok 4 - sprawdź wynik

Factory raportuje:

| Status | Znaczenie |
|--------|-----------|
| `completed` | Stack uruchomiony, bootstrap `ready` — aplikacja w pełni gotowa |
| `needs_setup` | Stack uruchomiony, ale wymaga przejścia setup wizard (`/setup`) |
| błąd | Stack nie gotowy — sprawdź raportowany etap awarii |

Potwierdź, że:

- `deploy/.env` został wyrenderowany (z prawami `0600`),
- sekrety zostały wygenerowane,
- stack Docker Compose działa,
- migracje przeszły,
- `/api/bootstrap/status` odpowiada poprawnym statusem,
- aplikacja ma pełny admin i pusty public/business.

### Po setup wizard

Gdy factory zwróci `needs_setup`:
1. Otwórz `/setup` w przeglądarce.
2. Użyj `BOOTSTRAP_SETUP_TOKEN` z `deploy/.env` (jeśli wymagany).
3. Zainicjalizuj runtime config i utwórz pierwszego `super_admin`.
4. Uruchom ponownie smoke test: `bash deploy/scripts/smoke-test.sh`.
5. Oczekiwany status bootstrap: `ready`.

## Bezpieczeństwo

- `deploy/.env` jest tworzony z prawami `0600` — nie zmieniaj tego.
- Manifest instancji nie może zawierać sekretów (service role key, hasła, tokeny).
- Factory blokuje uruchomienie, jeśli `deploy/.env` już istnieje lub `DATA_ROOT` nie jest pusty.
- Wartości manifestu są cytowane, aby zapobiec wstrzyknięciu kodu przez `.env`.

## Co jest osobne dla każdej instancji

- `.env`
- `COMPOSE_PROJECT_NAME`
- `DATA_ROOT`
- backupy
- domeny
- SMTP i OAuth sekrety

## Checklista po uruchomieniu

- czy `.env` nie trafił do commita,
- czy `deploy/.env` ma prawa `0600`,
- czy backupy zapisują się do katalogu tej instancji,
- czy storage nie współdzieli plików z inną instancją,
- czy `APP_BASE_URL` i `VITE_SUPABASE_URL` wskazują na ten VPS,
- czy smoke test przechodzi.
