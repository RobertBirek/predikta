# Instrukcje agentów Predikty

- Zawsze odpowiadaj po polsku. Pracuj w katalogu głównym repozytorium.
- Predikta jest platformą analizy statystycznej z własnym zapleczem administracyjnym. Obszary biznesowe rozwijaj pod `domains/<domain-key>`; pierwsza domena to `draws`.
- Zachowaj lokalne zmiany użytkownika. Przy rozbieżności dokumentacji z kodem sprawdź `package.json`, konfiguracje Vite i Vitest, `.github/workflows/ci.yml`, `deploy/compose.yaml` i `deploy/scripts/`.

## Środowisko i polecenia

- Node 22 i npm: `npm ci --legacy-peer-deps`. `npm run dev` ładuje `.env` przez Node, uruchamia Vite i rzeczywiste API na `DEV_PORT` (domyślnie 8080).
- `npm run dev:stack` uruchamia Compose z `deploy/.env`. Wcześniej sprawdź cel, nazwę projektu i wolumeny. Instalacja, monitoring i kopie: `deploy/README.md`.
- `VITE_SUPABASE_URL` musi być dostępny z przeglądarki. Lokalnie używaj adresu bramy z `deploy/README.md`. API w Dockerze korzysta z `SUPABASE_INTERNAL_URL`.
- Do lokalnego bootstrapu wymagany jest `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`, do synchronizacji `LOTTO_API_KEY`, a do kopii z `npm run dev` także `BACKUP_PG_DSN`. Nie wyświetlaj wartości.
- Na czystym stanowisku do testów jednostkowych i testowego buildu użyj ustawień CI: `VITE_SUPABASE_URL=http://localhost:54321` i `VITE_SUPABASE_PUBLISHABLE_KEY=test-publishable-key`. Nie używaj sekretów instancji.

## Weryfikacja

| Zakres                                 | Polecenie                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Pojedynczy test lub katalog            | `npm run test -- src/test/draws/stats.test.ts`                                                  |
| Lint pliku                             | `node_modules/.bin/eslint src/features/domains/draws/stats.ts`                                  |
| Pełny odbiór, kolejno                  | `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`                         |
| Migracje i REST na jednorazowej bazie  | `PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh`                                 |
| Harmonogramy i prywatność w PostgreSQL | `bash scripts/test-postgres.sh`                                                                 |
| Skrypty operacyjne                     | `python3 -B scripts/test-operations.py`                                                         |
| Playwright                             | Ustaw `E2E_BASE_URL` na wskazany cel, następnie `npm run test:e2e:smoke` lub `npm run test:e2e` |

- Typecheck używa `tsc -b` dla wszystkich projektów. `tsc --noEmit` na głównym `tsconfig.json` pomija referencje.
- Testy SQL wymagają lokalnych obrazów (`--pull=never`); wersje podają skrypty i CI. `PREDIKTA_GENERATE_TYPES=1` dodatkowo nadpisuje `src/integrations/supabase/types.ts` przed REST. Najpierw zabezpiecz lokalne zmiany.
- Po zmianie zależności wykonaj `npm audit` i `npm audit --omit=dev`. Podawaj liczbę testów pominiętych i rzeczywiście wykonanych. Sprawdź `git diff --check` i nowe pliki.

## Architektura

- `src/main.tsx` pobiera `/api/bootstrap/status` przed renderowaniem SPA. `server/api/router.ts` obsługuje żądania w Vite i w procesie `server/api-server.ts` (`API_PORT`, domyślnie 8787).
- Frontend: alias `@/` wskazuje `src/`. Używaj `src/components/ui/`, zmiennych motywu HSL, React Hook Form i Zod. Wspólne atrapy DOM: `src/test/setup.ts`.
- Trasy, prawa i etykiety: `src/features/routing/route-config.ts`. Nowa wtyczka wymaga `moduleKey`, wpisu w `PLUGIN_MODULE_KEYS` w `src/config/modules.ts` i migracji `system_modules`. Uwzględnij też `VITE_DISABLED_MODULES`.
- Domena: `src/features/domains/draws/`, `src/components/draws/`, `src/pages/{admin/,}draws/`, `server/domains/draws/`. Dla współdzielonego kodu sprawdź `Dockerfile.api` i `deploy/scripts/lib/web_release.py`.
- Kontrakty: `API.md`, `DOMAIN_MODEL.md`, `DB_SCHEMA.md`. Dodawaj nowe, późniejsze migracje w `supabase/migrations/`; skrypt sprawdza kolejność i sumy kontrolne.

## Dane i bezpieczeństwo

- `SECURITY.md` i `LEGAL_COMPLIANCE.md` są wiążące. Chronione operacje wymagają walidacji na backendzie, odpowiednich uprawnień, RLS i zaufanego audytu. Klient nie wstawia wpisów do `audit_logs`.
- Zachowaj ostatniego `super_admin`, ostatnią bezpieczną metodę logowania i dostęp administratora podczas konserwacji. Sprawdzaj politykę sesji i odmowy także poza UI.
- `SUPABASE_SERVICE_ROLE_KEY`, klucze zewnętrznych API i sekrety integracji pozostają po stronie serwera. Nie umieszczaj ich w `VITE_*`, logach, raportach ani kontekście agentów.
- Obszary gier wymagają bramki 18+. Nazwy gier stosuj wyłącznie informacyjnie, z klauzulą niezależności (§2). Nie używaj logo, kolorystyki ani identyfikacji operatorów. Zachowaj neutralne nazwy modułów i tras.
- Generator i AI wymagają widocznego zastrzeżenia. Zgoda na AI obejmuje jedno wysłanie danych. Analityka, marketing i personalizacja wymagają odrębnych zgód.
- Historia z eksportu LottoAnalyzer sięga dalej niż LOTTO OpenAPI. Nie nadpisuj surowej historii. Lotto i Lotto Plus współdzielą `drawSystemId` — filtruj po `result.gameType`. Dni licz w `Europe/Warsaw`.
- Analizy używają `qualified_draw_results` przed limitem. Po imporcie i synchronizacji sprawdź raport, błędy częściowe i świeżość statystyk. `check-gaps` korzysta z `check_draw_schedule_gaps`. Harmonogramy: `deploy/README.md`.

## Zapis zmian

- Commit, push, migracja trwałej bazy, odtworzenie i publikacja wymagają oddzielnego zlecenia. Przy zleconym commicie oznacz wkład agenta przez `Co-Authored-By` z rzeczywistą nazwą modelu i właściwym adresem do atrybucji.
