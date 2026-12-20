# API.md

## Cel

Zdefiniować kontrakty backendowe dla Predikty: Platform API (bootstrap, auth, backups, admin) oraz Domain API (domena `draws`).

## Formularze publiczne i rejestracja

Wysyłaj JSON metodą `POST`. Dla formularza kontaktowego i newslettera odpowiedź `200 {"ok":true}` potwierdza przyjęcie zgłoszenia. Błędy: `400 invalid_form`, `429` po przekroczeniu limitu, `503 submission_failed` przy niedostępnej usłudze.

| Ścieżka                        | Dane i skutki                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/auth/contact`            | `name` (1–120 znaków), `email` (adres lub pusty ciąg dla czatu), `subject` (opcjonalnie, do 200 znaków), `message` (1–10 000). Zgłoszenie i ewentualna odpowiedź trafiają do bazy w jednej transakcji.                                                                                           |
| `/api/auth/newsletter`         | `email`. Odpowiedź nie ujawnia stanu subskrypcji. Sprawdź `APP_BASE_URL` i dostarczanie poczty z `email_outbox`. Ponowne zgłoszenie w ciągu 24 godzin nie unieważnia wysłanego linku.                                                                                                            |
| `/api/auth/newsletter/confirm` | `token` (UUID z fragmentu `#` linku). Potwierdzenie jest jednorazowe i wygasa po 24 godzinach.                                                                                                                                                                                                   |
| `/api/auth/register`           | Oprócz danych logowania i aktualnych zgód podaj `ageConfirmed: true` i `birthDate` w formacie `YYYY-MM-DD`. Wiek liczony jest na dzień rejestracji w Polsce. Przy braku potwierdzenia lub wieku poniżej 18 lat: `400 age_confirmation_required`. W bazie pozostaje oświadczenie o pełnoletności. |

## Dostęp do konta i MFA

Po zalogowaniu i po zmianie tokenu wywołaj `supabase.rpc("get_session_policy")` w kontekście użytkownika. Odpowiedź zawiera cztery pola logiczne: `age_required`, `enabled` (MFA), `required` (wymóg dla tego konta) i `verified` (AAL2 ze zweryfikowanym TOTP). Brak danych, błąd lub niepełna odpowiedź blokują dostęp. Sprawdź politykę ponownie po każdej z poniższych czynności.

1. Przy `age_required: true`, również po OAuth lub przerwanym zapisie oświadczenia, wyślij `POST /api/auth/confirm-age` z tokenem Bearer oraz JSON `{ "birthDate": "YYYY-MM-DD", "ageConfirmed": true }`. API ustala właściciela z sesji i stosuje zasady wieku z rejestracji. Sukces lub ponowienie: `200 { "ok": true }`. Nieprawidłowa data, wiek poniżej 18 lat lub brak oświadczenia: `400 age_confirmation_required`. Data urodzenia nie jest zapisywana.
2. Przy `required: true` i `verified: false` skonfiguruj TOTP w Supabase Auth, jeśli brakuje zweryfikowanego czynnika, i zweryfikuj sesję kodem. Chronione operacje Node zwracają `403 age_confirmation_required` lub `403 mfa_required`. Niedostępna polityka: `503 policy_unavailable`. Bezpośrednie odczyty i zapisy PostgREST również podlegają kontroli sesji.

`POST /api/security/mfa` wymaga aktywnego superadministratora spełniającego bieżącą politykę, również przy wyłączaniu wymogu. Podaj `key` (`mfa_enabled`, `mfa_enforced_for_admins` albo `mfa_enforced_for_all`) i logiczne `value`. Włączenie wymogu włącza MFA. Wyłączenie MFA usuwa oba wymogi. Zmiany trzech ustawień i audyt zachodzą w jednej transakcji.

### Powiadomienia i konfiguracja w Realtime

Dla `notifications`, `webhooks` i `app_settings` subskrybuj zdarzenia `INSERT` i `UPDATE` tabeli `realtime_refresh`. Pole `topic` wskazuje źródło, a `revision` zmienia się przy kolejnej aktualizacji. Po sygnale i po ponownym połączeniu pobierz aktualne dane z kontrolą dostępu. Sygnał nie zawiera treści wiadomości ani ustawień. Użytkownik widzi sygnały własnych powiadomień, administrator także wspólne sygnały konfiguracji.

### Treści i moderacja

`settings.read` umożliwia odczyt danych administracyjnych CMS, formularzy i statystyk. Edycja treści, obsługa zgłoszeń i moderacja opinii wymagają również `settings.manage`. Autor może odczytać własną nieopublikowaną opinię. Publiczne formularze korzystają z `public_forms`. Eksport anonimowych zgłoszeń wymaga osobnego potwierdzenia tożsamości nadawcy.

## Prywatność konta

Przy wymuszeniu MFA dla administratorów lub wszystkich kont `POST /api/auth/erase-account` wymaga zweryfikowanego TOTP i sesji `aal2`. Odpowiedzi `403 mfa_required` i `503 mfa_unavailable` poprzedzają przygotowanie wniosku i usuwanie plików.

- `supabase.rpc("export_my_data")` — dane własne w JSON v2. Klient pobiera pliki ze zwróconych ścieżek `avatars` przez Storage i osadza je jako `dataUrl`. Błąd pobrania lub zmiana konta przerywa eksport.
- `supabase.rpc("request_account_erasure")` — zwraca UUID wniosku. Ponowienie podczas obsługi zwraca ten sam identyfikator.
- `POST /api/auth/erase-account` — Bearer aktywnego superadministratora z `compliance.manage`, JSON `{ "requestId": "<uuid>", "confirm": true }`. Właściciela ustala baza. `200 { "erased": true }` dopiero po zakończeniu. `400` błędne dane, `401/403` sesja lub uprawnienia/wniosek, `409` konieczna weryfikacja plików lub powiązań, `502` niepowodzenie Storage. Pliki współdzielone (np. branding) wymagają osobnego rozstrzygnięcia własności. Usunięcia awatarów nie można wycofać; po błędzie ponów ten sam otwarty wniosek.

## Synchronizacja wyników

Podaj `date_from` i `date_to` jako dni `YYYY-MM-DD`. Oba końce wchodzą do zakresu. Dla znacznika czasu ze strefą API wyznacza dzień w `Europe/Warsaw`. Domyślny limit to 31 dni (`DRAW_SYNC_MAX_RANGE_DAYS`). Klient API wyników ponawia odczyt przy HTTP 429, 502, 503 i 504.

Chronione operacje `/api/draws` wymagają aktywnego profilu bez `deleted_at` (`403 account_inactive`). `GET /api/draws/sync-health` wymaga `draws.sync`, tak jak lista zadań.

`GET /api/draws/check-gaps` wymaga `draws.manage`. W `games[]` pole `total_draws` liczy wyniki, `schedule_count` oczekiwane terminy, `missing_draws` brakujące terminy, a `gap_days` dni z brakami. `last_expected` i `last_missing` podają lokalny czas `Europe/Warsaw`. `missing_draws: null` oznacza brak podstaw do porównania. Raport od pierwszego dnia historii do teraz stosuje aktualny harmonogram; jego historyczne zmiany i opóźnienie synchronizacji mogą zawyżać liczbę braków.

`POST /api/draws/trigger-sync` zwraca wynik pojedynczej gry (`completed` albo `failed`). `POST /api/draws/sync-current` i `POST /api/draws/sync-jackpots` mogą zwrócić `completed_with_errors` z licznikiem `totals.failed`. Przy niepełnym odczycie informacji o grze lub kumulacji pozostaje poprzedni komplet danych tej gry. Klienci muszą sprawdzać treść odpowiedzi także dla HTTP 200. Błąd aktualizacji statystyk nie wycofuje zapisanych wyników. Import CSV zgłasza błąd, gdy nie udało się potwierdzić przeliczenia.

`POST /api/draws/import`: sprawdź `status`, `created`, `skipped`, `errors` i `statistics_failed`, także przy odpowiedzi 500. Zachowaj raport o zapisanych wierszach. Po błędzie przeliczenia sprawdź datę najnowszego snapshotu.

## Generowanie zestawów i AI

`POST /api/draws/generate`: podaj `game_id` i `mode` (`random`, `hot`, `cold`, `balanced`, `anti-popular`, `pro`). Dla trybów opartych na częstości API pobiera do 200 zakwalifikowanych wyników i zapisuje rozmiar próby. Brak historii: `503`. Nieobsługiwane filtry, tryb lub nieaktywna gra: `400`. Sukces: `201` z polem `set`. Zestawy służą rozrywce. Wyniki historyczne nie pozwalają przewidzieć kolejnego losowania.

Do `POST /api/draws/ai/{explanations,question,strategies,dream-numbers}` dołącz token użytkownika i `consent_given: true` po uzyskaniu zgody na konkretne wysłanie danych. Wymagane są aktywny profil i `ai.runtime.invoke`. W wywołaniu Edge `ai-runtime` z `action: "invoke"` obowiązuje ta sama zgoda, także w panelu administracji.

Przy ponowieniu tego samego żądania zachowaj nagłówek `Idempotency-Key` (w Edge: `idempotency_key`, do 200 znaków). Bez klucza nie ma ochrony przed duplikatem. Przez 24 godziny ponowne użycie klucza przez to samo konto zwraca `409 duplicate_request` po przyjęciu pierwszego żądania. Mechanizm nie przechowuje treści odpowiedzi. Kolejne świadome zapytanie z nowym kluczem może kosztować dodatkowo.

Brak budżetu i limit zapytań dają `429`. Przed wysłaniem runtime może pominąć niedostępny model. Zgoda użytkownika lub administratora obejmuje jedno wysłanie do dostawcy. Po odmowie (`502 provider_rejected`), nieznanym koszcie (`502 usage_unknown`), blokadzie treści lub braku potwierdzenia rozliczenia zakończ próbę. Ponowne wysłanie wymaga nowej zgody i nowego klucza. Wyjaśnienia mają charakter edukacyjny.

## Zasady dostępu

### Harmonogramy

Zadania synchronizacji losowań i kopii wysyłają `Authorization: Worker <token>` do Node. Zakres obejmuje dokładną metodę i ścieżkę, w tym identyfikator usuwanej kopii. Zadanie FX wysyła `Authorization: Bearer <token>` oraz `X-Predikta-Worker: fx` do `ai-providers` wyłącznie dla `sync_fx_rates`. Poświadczenie wystawia `deploy/scripts/lib/worker-token.py` na maksymalnie 300 s. `get_scheduler_actor` weryfikuje zakres i aktywnego superadministratora. Nie używaj poświadczenia zadania jako sesji użytkownika. Raportowanie próby odtworzenia ma osobny mechanizm autoryzacji.

### Backend Node API

Operacje `bootstrap`, `backups`, `migrations`, `payments` i `api-keys` są realizowane przez backend Node.js działający w Docker Compose po stronie serwera.

- Frontend nie wykonuje operacji wymagających `service_role_key`.
- UI korzysta z odpowiedzi już przetworzonych przez backend — bez surowych sekretów, kluczy ani poświadczeń.
- Nie tworzymy alternatywnych endpointów — UI projektujemy pod istniejące kontrakty z tego pliku.
- Jeśli wymagany endpoint nie istnieje, opisujemy wymagany kontrakt jako propozycję do implementacji.

## Zasada ogólna

Operacje uprzywilejowane nie mogą być wykonywane wyłącznie z klienta. Dla działań krytycznych używamy Edge Functions, RPC lub innych bezpiecznych operacji backendowych.

## Odpowiedzialność

- Wszystkie warstwy — produktową, UI, backendową i bezpieczeństwa — realizuje jeden zespół developerski.

## Standard dla każdej operacji

Każda operacja powinna określać:

- input
- output
- required permission
- audit required
- possible errors

## Auth

Źródło:

- Supabase Auth

Zakres:

- login
- register
- forgot password
- reset password
- logout
- Google OAuth
- MFA/TOTP

## Self-service profile

Operacje:

- getOwnProfile
- updateOwnProfile
- updateAvatar
- updatePreferredTheme

## Edge Function: admin-users

Operacje:

- listUsers
- createUser
- updateUser
- changeUserStatus
- assignUserRoles
- assignUserGroups
- softDeleteUser

Required permissions:

- users.read
- users.create
- users.update
- users.status.update
- users.roles.update
- users.groups.update
- users.delete

Każda zmiana:

- backend validation
- audit required

## Roles i Permissions

Operacje:

- listPermissions
- listRolePermissions
- updateRolePermissions
- listUserRoles
- updateUserRoles

Zasady:

- blokada self-lockout
- blokada utraty ostatniego super_admina
- audit required

## Groups

Operacje:

- listGroups
- createGroup
- updateGroup
- deactivateGroup
- assignUsersToGroup

## Notifications

Operacje:

- listCurrentUserNotifications
- markAsRead
- markAllAsRead

## Audit

Operacje:

- listAuditLogs
- filterAuditLogs
- readAuditDetails

Zasada:

- audit log read-only z UI

## Branding

Operacje:

- getBrandingSettings
- updateBrandingSettings
- listThemes
- createTheme
- updateTheme
- activateTheme
- deleteTheme

## SMTP

Operacje:

- getMaskedSmtpSettings
- updateSmtpSettings
- testSmtpConnection

Zasady:

- sekrety nie wracają do klienta
- audit required
- odczyt maskowany

## Email Templates

Operacje:

- listTemplates
- getTemplate
- updateTemplate
- previewTemplate

## Auth Providers

Operacje:

- listProviders
- updateProvider
- toggleProvider
- updateMfaPolicy

Zasady:

- nie wolno wyłączyć wszystkich bezpiecznych metod logowania
- audit required

## Registration Settings

Operacje:

- getRegistrationSettings
- updateRegistrationSettings

## Maintenance

Operacje:

- getMaintenanceState
- toggleMaintenanceMode

Zasady:

- admin bypass
- audit required
- wpływ natychmiastowy

## Edge Function: dispatch-webhook

Operacje:

- systemDispatch
- testDispatch

Zasady:

- HMAC signing (sekret pobierany z `vault.secrets` po `webhooks.secret_ref` — UUID wpisu vault)
- timeout konfigurowalny per webhook (`webhooks.timeout_seconds`, 1-30s)
- retry konfigurowalne per webhook (`webhooks.retry_count`, 0-10) z exponential backoff
- logging do `webhook_logs` (kolumny `event`, `payload`, `response_body`, `attempt_number`, `success`)
- brak ujawnienia sekretów (kolumna `secret_ref` zamiast plaintextu — kontrakt po Phase 2 C-07)

## Standardy błędów

- forbidden
- unauthorized
- validation_error
- resource_not_found
- invalid_state_transition
- masked_secret
- critical_safety_rule_blocked
- maintenance_mode_active
- provider_not_available

## Standardy eventów

- user.login
- user.logout
- profile.updated
- user.created
- user.invited
- user.status_changed
- user.password_reset
- user.role_changed
- user.groups_changed
- user.bulk_role_changed
- user.bulk_groups_changed
- permission.granted
- permission.removed
- system_module.updated
- webhook.created
- webhook.updated
- webhook.deleted
- webhook.dispatched
- webhook.test_dispatched
- branding_theme.imported
- branding_theme.created
- branding_theme.updated
- branding_theme.deleted
- branding_theme.default_set
- api_key.created
- api_key.updated
- api_key.rotated
- api_key.revoked
- payment.checkout_created
- payment.webhook_received
- payment.webhook_processed

### RPC audit (`log_audit_event`) — authenticated scope

`public.log_audit_event` dla roli `authenticated` jest celowo zawężone do akcji self-service:

- `user.login`
- `user.logout`
- `profile.updated`

Dodatkowe reguły bezpieczeństwa:

- `user.login` i `user.logout` wymagają `entity_type='user'` i `entity_id = auth.uid()`.
- `profile.updated` może dotyczyć tylko bieżącego użytkownika.
- `_details` musi być obiektem JSON.
- `_ip_address` przekazane przez klienta jest ignorowane (zapisywane jako `NULL`).

Operacje administracyjne i systemowe są audytowane wyłącznie przez backend/Edge Functions/DB triggers.

## Runtime Bootstrap API

`GET /api/bootstrap/status` jest także rekomendowanym endpointem healthcheck dla kontenera `admincore-api` w stacku Docker Compose.

### GET /api/bootstrap/status

Cel:
sprawdzić, czy aplikacja ma poprawną aktywną konfigurację DB.

Response:

- `status`: `ready | needs_setup | invalid_config | incompatible_version`
- `checks`:
  - `config_present`
  - `api_ok`
  - `db_ok`
  - `schema_version`
  - `min_schema_version`
  - `schema_compatible`
  - `issues[]` (`code`, `message`)
- `active_connection`:
  - `supabase_url`
  - `anon_key` (publishable key)
  - `service_role_key_masked`
  - `initialized_at`
  - `initialization_mode`

### POST /api/bootstrap/test-connection

Cel:
przetestować dane połączenia podane w wizardzie.

Auth (pre-setup):

- jeśli ustawiono `BOOTSTRAP_SETUP_TOKEN`, wymagany nagłówek `x-admincore-setup-token`.

Input:

- supabase_url
- anon_key
- service_role_key

Output:

- success
- api_ok
- db_ok
- schema_version
- min_schema_version
- schema_compatible
- issues[]

### POST /api/bootstrap/initialize

Cel:
zainicjalizować runtime połączenie i dane aplikacji.

Auth (pre-setup):

- jeśli ustawiono `BOOTSTRAP_SETUP_TOKEN`, wymagany nagłówek `x-admincore-setup-token`.

Input:

- mode
- connection.supabase_url
- connection.anon_key
- connection.service_role_key
- company_name (opcjonalnie)
- admin_user_id (opcjonalnie)
- backup_data (wymagane dla `restore_backup`)

Tryby:

- seed_default
- restore_backup
- attach_existing

Output:

- success
- status
- message
- issues[]

## Backup API

### POST /api/backups/create

`source_kind=scheduled` jest zarezerwowane dla harmonogramu. Kopia utworzona ręcznie ma `source_kind=runtime`. Próba oznaczenia ręcznej kopii jako automatycznej zwraca `403`.

### GET /api/backups

### GET /api/backups/:id

### DELETE /api/backups/:id

Odpowiedź `409 backup_protected` oznacza kopię domyślną, zmianę stanu w trakcie usuwania albo próbę zastosowania automatycznej retencji do kopii innego pochodzenia. Odśwież katalog i sprawdź stan kopii przed ponowieniem.

### POST /api/backups/:id/restore

### POST /api/backups/:id/set-default

Wymaga `super_admin` oraz zgodności `app_version` i `db_schema_version` z bieżącą instancją. Zmiana szablonu i audyt są atomowe dla pary wersji. Sukces: `200 { "backup": … }`. Brak wersji schematu lub niezgodność wersji: `409`.

### GET /api/backups/:id/download

## Migration API

### GET /api/migrations/profiles

### POST /api/migrations/profiles/test

### POST /api/migrations/start

### GET /api/migrations/jobs

### GET /api/migrations/jobs/:id

### POST /api/migrations/jobs/:id/cutover

## Zasady

- wszystkie operacje backup/restore/migration wymagają `super_admin`,
- wszystkie są auditowane,
- restore i migration muszą mieć preflight,
- sekrety nigdy nie wracają do klienta.

---

## Analytics Settings

Konfiguracja Google Tag Manager jest trzymana w `app_settings`:

- `analytics.gtm_enabled`
- `analytics.gtm_container_id`

Publiczny odczyt odbywa się przez RPC `get_public_analytics_config()`, dostępne dla `anon` i `authenticated`. Funkcja zwraca tylko bezpieczne pola:

- `enabled`
- `container_id`

UI admina zapisuje ustawienia przez `app_settings`; GTM ID musi mieć format `GTM-XXXXXXX`. Tagi GA4 konfiguruje się w samym GTM.

---

## Payments API

### POST /api/payments/checkout

Cel:
utworzyć checkout dla aktywnego mapowania planu płatności.

Auth:

- Bearer JWT użytkownika.

Input:

- `mapping_id`

Output:

- `checkoutUrl`
- `sessionId`

Zasady:

- backend pobiera provider, plan i mapping z DB przez service role,
- Stripe checkout wymaga `STRIPE_SECRET_KEY` i `external_price_id`,
- Buy Me a Coffee korzysta z publicznego `support_url` w konfiguracji providera,
- frontend nie dostaje sekretów providerów.

### POST /api/payments/webhooks/stripe

Cel:
obsługa webhooków Stripe.

Zasady:

- raw body,
- weryfikacja `Stripe-Signature`,
- wymaga `STRIPE_WEBHOOK_SECRET`,
- eventy są zapisywane w `payment_events`.

### POST /api/payments/webhooks/buymeacoffee

Cel:
obsługa webhooków Buy Me a Coffee.

Zasady:

- wymagana weryfikacja HMAC przez `BUYMEACOFFEE_WEBHOOK_SECRET` (`BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS=true` tylko w dev),
- eventy są zapisywane w `payment_events`.

---

## API Keys API

Klucze API są zarządzane przez `admincore-api`. Pełny sekret jest generowany po stronie backendu i zwracany tylko raz przy utworzeniu albo rotacji. W DB trafia wyłącznie SHA-256 hash oraz `key_prefix`.

Scope MVP:

- `read`
- `write`
- `admin`

### GET /api/api-keys

Auth:

- Bearer JWT.

Output:

- lista bezpiecznych rekordów kluczy bez `key_hash`.

Dostęp:

- użytkownik widzi własne klucze,
- użytkownik z `api.keys.read` lub `api.keys.manage` widzi wszystkie.

### POST /api/api-keys

Auth:

- Bearer JWT.

Input:

- `name`
- `scopes[]`
- `expires_at` opcjonalnie
- `owner_user_id` opcjonalnie dla admina z `api.keys.manage`

Output:

- `api_key` bez hasha,
- `secret` widoczny tylko w tej odpowiedzi.

### PATCH /api/api-keys/:id

Auth:

- Bearer JWT.

Input:

- `name`
- `scopes[]`
- `is_active`
- `expires_at`

Output:

- zaktualizowany `api_key`.

### POST /api/api-keys/:id/rotate

Auth:

- Bearer JWT.

Output:

- zaktualizowany `api_key`,
- nowy jednorazowy `secret`.

### DELETE /api/api-keys/:id

Auth:

- Bearer JWT.

Efekt:

- logiczne unieważnienie przez `revoked_at` i `is_active=false`.

### POST /api/api-keys/verify

Auth:

- brak sesji użytkownika,
- klucz w `Authorization: Bearer <api_key>`, `x-admincore-api-key` albo body `api_key`.

Output:

- `valid`
- dla poprawnego klucza: `key_id`, `owner_user_id`, `key_prefix`, `scopes`

Zasady:

- endpoint aktualizuje `last_used_at`,
- odrzuca klucze wyłączone, wygasłe i unieważnione,
- v1 nie autoryzuje jeszcze pozostałych endpointów `/api/*` tymi kluczami.

---

## AI Providers (Edge Function `ai-providers`)

Endpoint: `supabase.functions.invoke('ai-providers', { body: { action, ... } })`

Wszystkie akcje wymagają uwierzytelnienia. `has_permission()` sprawdza uprawnienie do danej akcji. Zmiana limitów, progu ostrzeżenia, reakcji na przekroczenie, waluty istniejącego dostawcy lub trybu rozliczeń wymaga dodatkowo `ai.budget.manage`.

| Akcja                       | Uprawnienie           | Audit event                                      |
| --------------------------- | --------------------- | ------------------------------------------------ |
| `list_providers`            | `ai.providers.read`   | —                                                |
| `get_provider`              | `ai.providers.read`   | —                                                |
| `create_provider`           | `ai.providers.manage` | `ai_provider.created`                            |
| `update_provider`           | `ai.providers.manage` | `ai_provider.updated` / `.enabled` / `.disabled` |
| `rotate_secret`             | `ai.providers.manage` | `ai_provider.secret_rotated`                     |
| `delete_provider`           | `ai.providers.delete` | `ai_provider.deleted`                            |
| `test_connection`           | `ai.providers.test`   | `ai_provider.connection_tested`                  |
| `sync_models`               | `ai.providers.sync`   | `ai_provider.models_synced`                      |
| `sync_pricing`              | `ai.providers.sync`   | `ai_provider.pricing_synced`                     |
| `sync_fx_rates`             | `ai.providers.sync`   | `fx_rates.synced`                                |
| `upsert_model_pricing`      | `ai.pricing.manage`   | `ai_model_pricing.updated`                       |
| `reorder_registered_models` | `ai.models.manage`    | `ai_model.reordered`                             |

### Zasady

- API key nigdy nie wraca do klienta — przechowywany w Vault, zwracany tylko przez `get_ai_provider_api_key_for_runtime()` (service_role)
- `create_provider`, `update_provider`, `rotate_secret` i `delete_provider` wywołują `mutate_ai_provider` przez klienta serwerowego. Zapis dostawcy, budżetu, klucza i audytu jest atomowy. Pominięte pola budżetu zachowują wartość. Sukces: `{id, success: true}`. Odmowa: `403`, brak dostawcy: `404`, niepotwierdzony zapis: `500`.
- `config` przyjmuje wyłącznie `sync_models`, `sync_pricing`, `sync_limits`, `sync_schedule`, `budget_monthly`, `budget_monthly_pln`, `budget_warning_threshold` i `budget_overflow_mode`. `extra_headers` jest niedozwolone. Klucz przekazuj osobno jako `api_key`.
- Lista i szczegóły są dostępne przez Edge. Widok `ai_providers_safe` zwraca `has_secret` oraz oczyszczoną konfigurację i diagnostykę. Klient nie ma bezpośredniego dostępu do tego widoku ani do `ai_provider_sync_jobs`.
- `upsert_model_pricing` zastępuje cennik dla `provider_id` i `model_id`. Wyślij pełną tablicę `pricing` stawek `{unit_type, price, currency}`. Pusta tablica usuwa wszystkie stawki. Sukces zwraca `total`, również zero. Brak modelu: `404`. Błędne stawki lub powtórzona jednostka: `400`.
- `reorder_registered_models` wymaga `category` i pełnej listy `ordered_ids` bez powtórzeń. Nieaktualna lub niespójna lista: `409`, odśwież kategorię. Każda z tych dwóch operacji zatwierdza wszystkie wiersze wraz z audytem w jednej transakcji.
- Szczegóły auditowe redagują klucze `api_key`, `secret`, `password`, `token`
- Sync job failure nie zmienia statusu providera na `sync_failed` dla nieobsługiwanych operacji (np. brak pricing API)
- `sync_fx_rates` używa NBP API; na błąd zewnętrzny zwraca `{success: false, error_code: 'nbp_unavailable'}` — nie rzuca wyjątku

---

## Domain API: draws

Domena `domains/draws` definiuje kontrakty dla analizy historycznych losowań, statystyk, generatora, dziennika użytkownika, importu, synchronizacji i AI explanations.

Kontrakty nie używają nazw operatorów. Wszystkie odpowiedzi są neutralne wobec marek. AI output zawsze zawiera disclaimer.

### Operacje odczytu (RLS, user-scoped gdzie dotyczy)

| Operacja                 | Opis                                                      |
| ------------------------ | --------------------------------------------------------- |
| `listDrawGames`          | Lista zdefiniowanych typów gier i ich parametrów.         |
| `getDrawGame`            | Szczegóły pojedynczej definicji gry.                      |
| `listDrawResults`        | Historia wyników losowań z filtrami (gra, zakres dat).    |
| `listDrawResultTiers`    | Stopnie wygranych dla danego wyniku.                      |
| `getDrawStatistics`      | Snapshot statystyczny (częstotliwości, hot/cold, zakres). |
| `listGeneratedSets`      | Historia wygenerowanych zestawów użytkownika.             |
| `listUserJournalEntries` | Prywatny dziennik użytkownika.                            |
| `listUserFavorites`      | Ulubione zestawy liczb użytkownika.                       |
| `listDrawImports`        | Historia importów użytkownika.                            |
| `listDrawSyncJobs`       | Historia jobów synchronizacji.                            |
| `listDrawAiExplanations` | Historia wygenerowanych opisów AI.                        |

### Operacje mutacji (trusted backend paths)

| Operacja                   | Opis                                            | Ścieżka                        |
| -------------------------- | ----------------------------------------------- | ------------------------------ |
| `generateSet`              | Generuje zestaw w danym trybie z disclaimerem.  | Backend API / Edge Function    |
| `createUserJournalEntry`   | Dodaje wpis do dziennika użytkownika.           | Backend API z RLS              |
| `updateUserJournalEntry`   | Aktualizuje wpis dziennika.                     | Backend API z RLS              |
| `deleteUserJournalEntry`   | Usuwa wpis dziennika.                           | Backend API z RLS              |
| `startDrawImport`          | Rozpoczyna import CSV z walidacją.              | Backend API                    |
| `startDrawSync`            | Uruchamia synchronizację z zewnętrznym źródłem. | Backend API                    |
| `requestDrawAiExplanation` | Generuje opis AI dla zestawu z disclaimerem.    | Backend API przez AI Providers |
| `saveFavoriteNumbers`      | Zapisuje ulubiony zestaw.                       | Backend API z RLS              |

### Zasady domeny

- dane zewnętrznych operatorów są wyłącznie danymi referencyjnymi, nie strukturą produktu,
- sync i import przechodzą przez trusted backend paths,
- sekrety dostępu do zewnętrznych API nigdy nie trafiają do klienta,
- generator i AI explanation zawsze zawierają disclaimer i nie sugerują gwarancji wyniku,
- dane dziennika użytkownika są owner-scoped, eksportowalne i usuwalne,
- operacje mutacji dziennika wymagają walidacji i audytu dla krytycznych ścieżek.
