# DB_SCHEMA.md

> **Stan dokumentu:** 2026-06-24 — opisuje **rzeczywisty stan bazy** po migracjach P0, Phase 2, AI Providers, legal docs, analytics, payments, API keys oraz **planowany słownik encji domeny `draws`** (sekcja Domain Schema poniżej).
> Sekcja "Backlog zmian schematu" na końcu pliku zbiera różnice między tym stanem a docelowym modelem domeny z `DOMAIN_MODEL.md`.

## Zmiany z 20 grudnia 2026

Poniższe uzupełnienie dotyczy migracji z prefiksem `20261220`. Kontrakty klientów opisuje [API.md](API.md).

| Migracja                               | Zmiana i zgodność                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private_forms`                        | Formularze publiczne udostępniają tylko pola widoku `public_forms`. Kontakt i newsletter wymagają backendu. W tabeli subskrybentów pozostaje skrót tokenu i termin jego ważności. Dotychczasowe niepotwierdzone linki tracą ważność. Klient nie ma dostępu do tokenów.                                                                                                                                         |
| `atomic_mfa`, `session_policy`         | `set_mfa_setting` sprawdza rolę `super_admin` i bieżącą politykę sesji w blokadzie transakcyjnej. Zapisuje trzy spójne flagi z audytem. Trigger `guard_mfa_settings` blokuje bezpośrednie dodanie, podmianę klucza, edycję i usunięcie flag przez klienta. Zestaw polityk RLS `app_settings` pozostaje zgodny z weryfikatorem odtwarzania.                                                                     |
| `ads_and_counts`                       | Jedna konfiguracja reklam. Przy duplikatach pozostaje ostatnio zmieniona, z wyłączoną emisją do weryfikacji. `page_counts()` i `section_counts()` działają z prawami wywołującego. Wiersz `page IS NULL` zawiera sumy i liczbę różnych sesji we wszystkich ścieżkach.                                                                                                                                          |
| `qualified_draws`                      | Widok `qualified_draw_results` korzysta z RLS wywołującego. Wyłącza wyniki oczekujące na weryfikację liczb. Dla `reason='tiers'` liczby pozostają w analizie, a aplikacja pomija kwoty. `draw_frequency_state` nadal obejmuje pełną historię. `compute_draw_statistics` odejmuje wykluczone losowania. Zmiana weryfikacji uruchamia przeliczenie.                                                              |
| `journal_validation`                   | Walidacja liczb, kwot i powiązań `ticket:` obejmuje właściciela, grę i zestaw. Dla transakcji obowiązuje RLS właściciela. Ograniczenia `NOT VALID` chronią nowe zapisy i aktualizacje bez przepisywania starych wpisów. Datę zapisu zestawu nadaje baza.                                                                                                                                                       |
| `ai_accounting`, `ai_monthly_currency` | Tylko `service_role` może zarezerwować środki i rozliczyć próbę. `ai_request_keys` zawiera skrót identyfikujący żądanie użytkownika i termin ważności. Przy kolejnych żądaniach funkcja usuwa wygasłe wpisy. `ai_attempts.price_quote` utrwala ceny i kurs na czas rozliczenia. `ai_monthly_provider_cost` pokazuje rozliczony koszt w PLN i jego przeliczenie według bieżącego kursu. Brak kursu daje `NULL`. |

### Sesja i dostęp do danych

- `get_session_policy()` zwraca `age_required`, `enabled`, `required` i `verified` dla aktywnego profilu z `aal1` lub `aal2`. Oświadczenie w `registration_age_attestations` obowiązuje niezależnie od dostawcy logowania. Baza nie przechowuje daty urodzenia. `verified` wymaga `aal2` i zweryfikowanego TOTP.
- Dla roli `authenticator` parametr `pgrst.db_pre_request` wskazuje `public.enforce_session_policy`. PostgREST sprawdza żądania `authenticated` przed wykonaniem zapytania. Poza kontrolą pozostają cztery RPC: `get_session_policy`, `get_setup_status`, `mark_profile_last_login` i `log_audit_event`. Nadal obowiązują ich własne uprawnienia.
- Storage i Realtime korzystają z `session_access_allowed()` w RLS. W Storage ten warunek uzupełnia polityki `storage.objects` i `storage.buckets`. W Realtime obejmuje `webhook_logs`, `branding_themes` i `realtime_refresh`. Publiczny wygląd strony pochodzi z `branding_settings`.
- Zamiast wierszy `notifications`, `webhooks` i `app_settings` publikacja `supabase_realtime` zawiera sygnały `realtime_refresh`. Trigger aktualizuje `revision` jednego wiersza na parę `(topic, user_id)`. Powiadomienia trafiają do właściciela, sygnały bez odbiorcy do administratorów. Klient pobiera treść ponownie ze źródła z kontrolą dostępu.
- `settings_access` rozdziela `settings.read` od zapisu wymagającego także `settings.manage`. Autor widzi własny wpis w `reviews` przed moderacją. `draw_sync_access` wymaga `draws.sync` do odczytu `draw_sync_jobs`. Zapis zadań i `compute_all_draw_statistics()` pozostają po stronie serwera.

### Operacje serwerowe

- `set_default_backup_template` blokuje parę wersji aplikacji i schematu oraz docelową kopię. Sprawdza aktywnego superadministratora, ustawia domyślną kopię i zapisuje `backup.default_set` w jednej transakcji. `protect_default_backup` blokuje usunięcie domyślnej kopii. Klient nie może zmieniać `backup_catalog`.
- `mutate_ai_provider` korzysta z tej samej blokady dostawcy co rezerwacje kosztu. W jednej transakcji zmienia dostawcę, miesięczny budżet, sekret Vault i audyt. Pominięte pola budżetu zachowują poprzednie wartości. `log_audit_event_as` przyjmuje adres IP jako tekst i zapisuje go w kolumnie `inet`.
- `replace_ai_model_pricing` zastępuje komplet stawek jednego modelu. Po ręcznej zmianie czyści poprzednie przeliczenie na PLN. `reorder_ai_models` sprawdza listę modeli kategorii pod blokadą i ustawia priorytety według kolejności identyfikatorów. Każde RPC wymaga `service_role`, sprawdza uprawnienie aktora i zwraca liczbę zapisanych wierszy. Błąd audytu wycofuje całą operację.
- `get_scheduler_actor(p_scope)` dla roli `anon` wymaga podpisanego poświadczenia zadania, zgodnego zakresu i aktywnego `super_admin`. Funkcja zwraca wyłącznie identyfikator aktora. Zakresy opisuje [API.md](API.md#harmonogramy).

Weryfikacja lokalna: `PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh`. Skrypt zakłada odrębną sieć i jednorazową bazę, uruchamia migracje, `scripts/checks/*.sql` oraz testy REST. Opcja `PREDIKTA_GENERATE_TYPES=1` nadpisuje `src/integrations/supabase/types.ts` przed testami REST. Zabezpiecz lokalne zmiany, porównaj wynik i uruchom `npm run typecheck`.

## Prywatność konta po migracji `20261216150000_account_privacy.sql`

Test integracyjny `bash scripts/test-supabase-migrations.sh` odtwarza wszystkie migracje na świeżym PostgreSQL z GoTrue i Storage. Wymaga lokalnych obrazów z wersjami wskazanymi w skrypcie, używa sieci wewnętrznej bez publikowania portów i syntetycznych danych. Sprawdza zachowanie SQL i RLS, nie przesyła plików przez HTTP.

- `export_my_data()` — RPC `VOLATILE`, pojedynczy JSON v2 dla `auth.uid()`, bez limitu liczby pozycji kolekcji PostgREST. Wartości kluczy, notatki wewnętrzne i surowe odpowiedzi płatnicze są wyłączone. Zapis audytu jest częścią transakcji.
- `request_account_erasure()` — tworzy lub zwraca własny otwarty wniosek. `guard_erasure_status` blokuje ręczne zakończenie, zmianę właściciela i odrzucenie po rozpoczęciu. Wycofano dostęp aplikacji do `anonymize_user`.
- `process_account_erasure(actor, rid, finalize)` — tylko `service_role`. Weryfikuje aktywnego superadministratora z `compliance.manage` oraz wniosek innego użytkownika bez roli `super_admin`. Po usunięciu awatarów finalizacja usuwa preferencje, powiadomienia, członkostwa i konto Auth; FK `ON DELETE CASCADE` obejmują profil, wnioski i dane draws. Zostają dziennik audytu i zapisy rozliczeń zgodnie z regułami FK. Wpis `compliance.account_erased` identyfikuje wniosek po usunięciu jego rekordu.
- Test: `bash scripts/test-postgres.sh` na izolowanym PostgreSQL z minimalnym schematem testowym. W CI używa `PREDIKTA_TEST_POSTGRES_IMAGE_ID`, lokalnie wymaga lokalnego `postgres:16-alpine` albo wskazania ID obrazu.

## Kompletność po migracji `20261216140000_check_draw_schedule_gaps.sql`

`check_draw_schedule_gaps(p_as_of timestamptz default now())` zwraca jedną tablicę JSONB dla aktywnych gier. Wywołanie tylko przez `service_role`. Funkcja porównuje minuty losowań w `Europe/Warsaw` z aktualnym harmonogramem, w tym z interwałami gier szybkich. Test SQL obejmuje ponad 1000 wyników, zmiany czasu, duplikat i brak najnowszego terminu.

## Statystyki przyrostowe — `20261216160000_incremental_draw_frequency.sql`

`draw_frequency_state` przechowuje liczbę losowań i częstości liczb głównych oraz specjalnych per gra. RLS bez polityk klienckich. Funkcja `compute_draw_statistics(uuid,text)` zapisuje snapshot i jest dostępna dla API przez `service_role`. Operacje na tej samej grze blokują wiersz stanu na czas transakcji. Daty korzystają z indeksu `idx_draw_results_game_date`.

Triggery po instrukcji INSERT, UPDATE i DELETE aktualizują liczniki. Powyżej 4096 wierszy przejściowych na grę (UPDATE liczy stary i nowy wiersz) ustawiają `total_draws = NULL`. Pierwsze wywołanie RPC, także po unieważnieniu lub TRUNCATE, odbudowuje liczniki z historii. Importy muszą mieć włączone triggery.

Regresja: `bash scripts/test-postgres.sh`. Benchmark: `bash scripts/benchmark-draw-statistics.sh` (lokalny obraz `postgres:16-alpine`, 675 tys. syntetycznych wyników, tmpfs 1536 MiB, porównanie snapshotów i 4 równoległych klientów).

## Zasada: DB_SCHEMA.md vs DOMAIN_MODEL.md

- **DB_SCHEMA.md** opisuje faktyczny stan self-hosted Supabase po zastosowanych migracjach — to jest źródło prawdy dla aktualnego stanu bazy.
- **DOMAIN_MODEL.md** opisuje model docelowy i backlog — propozycje przyszłych zmian wymagające osobnych migracji i zatwierdzenia.
- W przypadku rozbieżności między plikami: DB_SCHEMA.md = stan obecny, DOMAIN_MODEL.md = propozycja przyszła.
- UI projektuje się na podstawie faktycznego stanu z DB_SCHEMA.md. Zmiany schematu wymagają osobnego zadania technicznego.

## Założenia globalne

- `profiles.user_id = auth.users.id` (`profiles.id` jest technicznym PK rekordu profilu)
- RLS domyślnie aktywne na wszystkich tabelach
- logical delete dla użytkownika (`profiles.deleted_at`)
- sekrety nie wracają do klienta — SMTP password, webhook secrets i AI provider keys są w `vault.secrets`; payment provider secrets są wyłącznie w env/runtime; API keys są hashowane w DB
- settings krytyczne wymagają audit log (obecnie inline w handlerach UI, brak triggerów aktywnych w `public`)
- bezpośredni `INSERT` do `public.audit_logs` jest odebrany rolom `anon` i `authenticated`; audit trafia wyłącznie przez zaufane funkcje, triggery lub backend service role

## Zarządzanie schematem

- model domeny i znaczenie encji: źródłem jest PRD oraz uzgodnienia produktowe
- techniczna implementacja tabel, indeksów, RLS i migracji: osobne zadania developerskie

## Enumy faktyczne

### app_role (enum w DB)

- super_admin
- admin
- user

### profile_account_status (enum w DB)

- active
- inactive
- suspended
- invited

### Pola tekstowe traktowane jako enum (docelowo do migracji na enum)

- `profiles.theme_preference`: `system | light | dark`
- `notifications.type`: `info | success | warning | error`
- `auth_providers.provider_type`: `email_password | oauth | mfa`
- `app_setup_config.db_type`: `postgres`
- `payment_providers.provider_type`: `stripe | buymeacoffee | custom`
- `payment_provider_plan_mappings.mode`: `payment | subscription | support`
- `payment_checkout_sessions.status`: `pending | completed | expired | failed`
- `payment_transactions.status`: `pending | succeeded | failed | refunded | unmatched`
- `payment_subscriptions.status`: `active | past_due | canceled | incomplete | unknown`
- `payment_events.status`: `received | processed | failed | ignored`
- `user_plan_entitlements.status`: `active | expired | revoked`

## Reguły statusów użytkownika

Legalne przejścia (egzekwowane w warstwie aplikacji):

- invited -> active
- active -> inactive | suspended | deleted
- inactive -> active | suspended | deleted
- suspended -> active | deleted

Każda zmiana statusu:

- wymaga permission check po backendzie,
- wymaga audit log,
- nie może opierać się tylko na UI.

---

## Tabele istniejące w bazie

### profiles

- id uuid pk default gen_random_uuid()
- user_id uuid not null (logiczny FK do auth.users.id)
- first_name text default ''
- last_name text default ''
- avatar_url text default ''
- phone text default ''
- address text default ''
- address_line_1 text default ''
- address_line_2 text default ''
- city text default ''
- postal_code text default ''
- country text default ''
- company_name text default ''
- tax_id text default ''
- billing_address text default ''
- billing_city text default ''
- billing_postal_code text default ''
- billing_country text default ''
- theme_preference text default 'system'
- locale text default 'pl'
- account_status profile_account_status default 'active'
- onboarding_completed boolean default false not null
- last_login_at timestamptz
- deleted_at timestamptz
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS:

- `Users can view own profile`: SELECT gdzie `auth.uid() = user_id OR is_admin(auth.uid())`
- `Users can update own profile`: UPDATE z analogicznym warunkiem
- `System can insert profiles`: INSERT gdzie `auth.uid() = user_id`

> ⚠️ Rozbieżność z `DOMAIN_MODEL.md`: nazwa `theme_preference` zamiast `preferred_theme`. Zamiast pojedynczego `address`/`city`/... mamy split `address_line_1/2` oraz dodatkowy zestaw `billing_*`.

### user_roles

- id uuid pk
- user_id uuid not null
- role app_role not null default 'user'
- assigned_by uuid
- assigned_at timestamptz not null
- created_at timestamptz default now() not null

RLS:

- self-read + admin read
- INSERT/UPDATE/DELETE tylko admin (super_admin może nadawać rolę super_admin; admin nie może modyfikować własnych ról)

### permissions

- id uuid pk
- code text not null (unikalność egzekwowana w aplikacji + seedach)
- name text not null
- description text default ''
- category text default 'general' not null
- created_at timestamptz default now() not null

RLS: read dla adminów, manage dla super_admin.

### role_permissions

- id uuid pk
- role app_role not null
- permission_id uuid not null
- created_at timestamptz default now() not null

RLS: read dla adminów, manage dla super_admin.

### rate_limits

- id uuid pk
- bucket text not null
- key text not null
- window_start timestamptz not null
- count integer not null default 0
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS: tylko backendowa funkcja `claim_rate_limit(...)`.

### groups

- id uuid pk
- slug text not null unique
- name text not null
- description text default ''
- is_active boolean default true not null
- created_by uuid
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS: read authenticated, manage admin.

### user_groups

- id uuid pk
- user_id uuid not null
- group_id uuid not null
- assigned_by uuid
- assigned_at timestamptz not null default now()
- created_at timestamptz default now() not null

RLS: self-view + admin-manage.

### audit_logs

- id uuid pk
- user_id uuid nullable (aktor; `NULL` dla zaufanych workerów systemowych)
- action text not null
- entity_type text
- entity_id text
- details jsonb default '{}'
- ip_address inet
- created_at timestamptz default now() not null

RLS:

- admin SELECT all
- user SELECT własnych (`auth.uid() = user_id`)
- **brak polityki INSERT dla `authenticated`** (odebrana w ramach C-03 — migracja `20260419125803`)
- zapis wyłącznie przez:
  - funkcję `public.log_audit_event(_action, _entity_type, _entity_id, _details, _ip_address)` (SECURITY DEFINER; dla `authenticated` tylko akcje self-service: `user.login`, `user.logout`, `profile.updated`),
  - funkcję `public.log_audit_event_as(_actor_id, ...)` dla zaufanych ścieżek `service_role`,
  - funkcję `public.record_restore_drill_audit(...)` dla raportów restore drillu; `SECURITY DEFINER` dostępna wyłącznie dla `service_role`, serializuje przejścia advisory lockiem dla `run_id`, wymaga niepustych `status`, `run_id`, `stage`, `duration_ms` i `cleanup_result`, dopuszcza `backup_id_hash = NULL` wyłącznie dla stanów `started` i `failed`, wymaga jednego wpisu `started` przed pojedynczym wpisem terminalnym, idempotentnie akceptuje ponowione `started` oraz identyczny terminalny action/details i tworzy zredagowany rekord z `user_id = NULL` oraz `details.system_actor = 'restore_drill_worker'`,
  - triggery DB: `audit_webhook_change`, `log_settings_change`, `audit_table_change`, `audit_role_permission_change`, `audit_system_module_change`, `audit_widgetlab_theme_import`.

> ⚠️ Brak pól `target_user_id`, `user_agent`, `severity`.

### notifications

- id uuid pk
- user_id uuid not null
- title text not null
- message text default '' not null
- type text default 'info' not null
- link text
- is_read boolean default false not null
- created_at timestamptz default now() not null

RLS: read/update własnych; INSERT dla self lub admina; brak DELETE.

> ⚠️ Brak `read_at`. `type` jest `text`, docelowo enum.

### app_settings

- id uuid pk
- key text not null (unikalność egzekwowana w aplikacji)
- value jsonb default '{}' not null
- description text default ''
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS:

- super_admin manage
- admin SELECT
- user SELECT/INSERT/UPDATE własnych preferencji notyfikacji (`key = 'notif_prefs_' || auth.uid()`)

> ⚠️ Model klucz/wartość zamiast strukturalnego (brak `value_type`, `is_public`, `is_sensitive`, `updated_by`). Trigger `log_settings_change` jest aktywnie podpięty pod `app_settings` (AFTER INSERT/UPDATE) i automatycznie zapisuje wpisy do `audit_logs` (`action='settings.updated'`) oraz do `setting_history` (`setting_domain='app_settings'`, `setting_key=app_settings.key`).

### setting_history

- id uuid pk
- setting_domain text not null default `'app_settings'`
- setting_key text not null
- old_value jsonb
- new_value jsonb
- changed_by uuid (`auth.uid()` w momencie zmiany; może być NULL przy zmianach systemowych)
- source text not null default `'update'` (`insert` / `update` / `delete`)
- changed_at timestamptz default now() not null

RLS: tylko admin SELECT; brak INSERT/UPDATE/DELETE z poziomu API — wpisy są tworzone wyłącznie przez triggery (`log_settings_change`, `audit_table_change`).

Kontrakt `setting_domain` ↔ `setting_key`:

- `app_settings` → `setting_key = app_settings.key`
- `smtp_settings` / `branding_settings` / `auth_providers` / `registration_settings` → `setting_key = <row id>::text`

Wrażliwe pola redagowane przed zapisem (zarówno w `setting_history`, jak i w `audit_logs.details`):

- `auth_providers.config` (zawiera client secrets dostawców OAuth) — usuwany z `old_value`/`new_value`
- `smtp_settings.password` (gwardia — hasło jest trzymane w `vault.secrets`, nie w kolumnie tabeli; pole pomijane na wszelki wypadek)

### app_setup_config (NOWE — używane przez Setup Wizard)

- id uuid pk
- db_type text default 'postgres' not null
- supabase_url text
- external_host text
- external_port integer
- external_db_name text
- is_initialized boolean default false not null
- initialized_at timestamptz
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS:

- super_admin manage (ALL)
- authenticated SELECT
- anon SELECT (potrzebne do detekcji `needs_setup` przed logowaniem)

### branding_settings

Jeden globalny rekord. Płaski model tokenów (light + dark dla każdego elementu UI):

Pola identyfikacji:

- id uuid pk
- app_name text not null default 'Predikta'
- app_description text default ''
- default_theme text default 'system' not null

Logo / favicon:

- logo_square_url, logo_horizontal_url, logo_dark_url, logo_dark_square_url, favicon_url

Kolory light:

- primary_color, secondary_color, background_color, foreground_color
- border_color, muted_color, destructive_color
- sidebar_color, sidebar_hover_color, sidebar_active_color
- sidebar_foreground_color, sidebar_foreground_hover_color, sidebar_foreground_active_color, sidebar_muted_foreground_color
- chart_1_color … chart_5_color

Kolory dark (analogiczny zestaw z prefiksem `dark_`):

- dark_primary_color, dark_secondary_color, dark_background_color, dark_foreground_color
- dark_border_color, dark_muted_color, dark_destructive_color
- dark_sidebar_color, dark_sidebar_hover_color, dark_sidebar_active_color
- dark_sidebar_foreground_color, dark_sidebar_foreground_hover_color, dark_sidebar_foreground_active_color, dark_sidebar_muted_foreground_color
- dark_chart_1_color … dark_chart_5_color

Pozostałe tokeny:

- border_radius text default '0.5rem'
- box_shadow text default 'none'
- box_shadow_color, dark_box_shadow_color
- custom_css text

Audyt:

- created_at, updated_at

RLS: public SELECT (strony logowania potrzebują brandingu); super_admin manage.

> ⚠️ Brak `active_theme_id`, `dark_mode_enabled`, `support_email`, `product_name`, `updated_by`. Aktywacja motywu odbywa się przez kopiowanie pól z `branding_themes` do `branding_settings`.

### branding_themes

- id uuid pk
- name text not null
- description text default ''
- tokens_json jsonb default '{}' not null (po Phase 2 C-05; wcześniej `color_data`)
- typography_json jsonb default '{}' not null (rodziny fontów motywu; aplikowane runtime przez `applyThemeTypography`)
- spacing_json jsonb default '{}' not null (informacyjne — nieaplikowane runtime)
- overrides_json jsonb default '{}' not null
- source text (np. `widgetlab`, `system`)
- source_meta jsonb
- border_radius text default '0.5rem'
- box_shadow text default 'none'
- is_default boolean default false not null
- created_by uuid
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS: bezpośredni SELECT tylko `authenticated`; manage admin. Rola `anon` nie odczytuje tabeli — może wywołać wyłącznie `get_public_branding_theme_typography()`, które zwraca `{ "fontFamily": ... }` dla motywu `is_default=true`.

Seed systemowy: motyw `Predikta Core` (`source='system'`, `is_default=true`, gdy nie istnieje inny domyślny motyw) z migracji `20260913120000_predikta_brand_identity.sql` — zgodny z kształtem tokenów mapera WidgetLab 1.1. Migracja audytuje tylko wykonaną zmianę seeda jako akcję systemową; trigger audytu importów pomija `source <> 'widgetlab'`.

> ⚠️ DB_SCHEMA wspominał `is_active` i `is_system` — zastąpione pojedynczym `is_default`.

### auth_providers

- id uuid pk
- provider_name text not null
- provider_type text not null (`email_password | oauth | mfa`)
- is_enabled boolean default false not null
- config jsonb default '{}' not null
- display_order integer default 0 not null
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

Widok bezpieczny: `auth_providers_safe` (ukrywa kolumnę `config`).

RLS: read + manage tylko super_admin (manage / select).

> ⚠️ DB_SCHEMA mówił o `provider_code text pk` i `config_json` — w DB jest `id uuid pk`, `provider_name`, `config`. Brak `updated_by`.

### registration_settings

- id uuid pk
- allow_self_signup boolean default true not null
- allow_admin_creation boolean default true not null
- allow_email_invitation boolean default true not null
- require_email_verification boolean default true not null
- default_role app_role default 'user' not null
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS: read authenticated, manage super_admin.

> ⚠️ Inne nazwy niż w DOMAIN_MODEL: `allow_self_signup` (nie `self_signup_enabled`), `require_email_verification` (nie `email_verification_required`). Brak `invite_only_mode`, `approved_domains_json`, `updated_by`.

### smtp_settings

- id uuid pk
- host text default ''
- port integer default 587
- username text default ''
- encryption_type text default 'tls' (`tls | ssl | none`)
- sender_name text default ''
- sender_email text default ''
- is_active boolean default false not null
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

Widok bezpieczny: `smtp_settings_safe`.

Hasło SMTP NIE jest kolumną w tej tabeli — przechowywane jest w `vault.secrets` pod nazwą `smtp_password` i edytowane wyłącznie przez RPC `update_smtp_settings(...)`.

RLS: read + manage tylko super_admin.

> ⚠️ Brak `password_secret_ref`, `reply_to_email`, `updated_by`. Uwaga: `get_smtp_password_for_runtime()` jest zarejestrowana — patrz sekcja "Funkcje pomocnicze".

### email_templates

- id uuid pk
- code text not null
- slug text not null unique
- name text not null
- subject text default '' not null
- html_body text default '' not null
- plain_text_body text default '' not null
- is_active boolean default true not null
- created_at, updated_at

RLS: read admin, manage super_admin.

### webhooks

- id uuid pk
- name text not null
- url text not null (DOMAIN_MODEL używał `target_url`)
- events jsonb default '[]' not null (DOMAIN_MODEL używał `subscribed_events_json`)
- secret_ref text (po Phase 2 C-07; trigger `normalize_webhook_secret_ref` migruje wartość do `vault.secrets` i zapisuje uuid)
- timeout_seconds integer default 10 not null (CHECK 1-30 egzekwowany w aplikacji)
- retry_count integer default 3 not null (CHECK 0-10 w aplikacji)
- is_active boolean default true not null
- created_by uuid
- created_at, updated_at

Funkcja `normalize_webhook_secret_ref()` jest ZDEFINIOWANA, ale **nie jest podpięta jako trigger** — normalizacja sekretów wymaga ręcznego wywołania lub aktywacji triggera (backlog).

RLS: read admin, manage super_admin.

### webhook_logs

- id uuid pk
- webhook_id uuid not null
- event text not null (DOMAIN_MODEL używał `event_code` + FK do `webhook_events`)
- payload jsonb default '{}'
- response_status integer
- response_body text
- success boolean default false not null
- is_success boolean
- attempt_number integer not null
- created_at timestamptz default now() not null

RLS: read admin, INSERT przez admina (faktycznie powinno być service-role-only — backlog).

> ⚠️ Brak `request_headers_json`, `duration_ms`, FK do `webhook_events`.

### webhook_events

- code text not null pk
- name text not null
- description text default ''
- payload_schema_json jsonb default '{}'
- is_active boolean default true not null
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

RLS: admin SELECT, super_admin manage. Tabela jest źródłem prawdy listy zdarzeń webhooków w UI (`WebhooksSettingsPage` ładuje aktywne kody przez `useQuery`).

### payment_providers

- id uuid pk
- key text unique not null (`stripe`, `buymeacoffee`, custom)
- name text not null
- provider_type text not null
- is_enabled boolean default false not null
- public_config jsonb default '{}'
- created_at / updated_at timestamptz

RLS: SELECT dla authenticated; zarządzanie wymaga `payments.manage`. Sekrety providerów nie są przechowywane w tej tabeli — są czytane przez `admincore-api` z env/runtime.

### payment_plans

- id uuid pk
- key text unique not null
- name text not null
- description text default ''
- entitlement_keys text[] default '{}'
- duration_days integer nullable
- is_active boolean default true
- sort_order integer default 100
- created_at / updated_at timestamptz

RLS: SELECT dla authenticated; zarządzanie wymaga `payments.manage`.

### payment_provider_plan_mappings

Mapowania providerów na plany i zewnętrzne identyfikatory produktów/cen.

Kluczowe pola: `provider_id`, `plan_id`, `external_price_id`, `external_level_id`, `min_amount`, `currency`, `mode`, `public_label`, `checkout_enabled`.

RLS: SELECT dla authenticated; zarządzanie wymaga `payments.manage`.

### payment_checkout_sessions

Sesje checkout użytkowników. Kluczowe pola: `user_id`, `provider_id`, `mapping_id`, `status`, `external_session_id`, `external_url`, `amount`, `currency`, `metadata`.

RLS: użytkownik widzi własne rekordy; admin z `payments.read` widzi wszystkie.

### payment_transactions

Transakcje z providerów płatności. Kluczowe pola: `user_id`, `provider_id`, `mapping_id`, `external_transaction_id`, `amount`, `currency`, `status`, `payer_email`, `raw_payload`, `occurred_at`.

RLS: użytkownik widzi własne rekordy; admin z `payments.read` widzi wszystkie.

### payment_subscriptions

Subskrypcje z providerów płatności. Kluczowe pola: `user_id`, `provider_id`, `mapping_id`, `external_subscription_id`, `status`, `current_period_end`, `raw_payload`.

RLS: użytkownik widzi własne rekordy; admin z `payments.read` widzi wszystkie.

### surveys

Główna tabela ankiet. Admin tworzy ankietę, określa pytania, publikuje (is_active). Użytkownicy wypełniają — jedna odpowiedź na użytkownika na ankietę.

- id uuid pk default gen_random_uuid()
- title text not null (CHECK NOT BLANK)
- description text not null default ''
- is_active boolean not null default false
- starts_at timestamptz nullable (kiedy ankieta staje się widoczna)
- ends_at timestamptz nullable (kiedy ankieta przestaje być widoczna; CHECK ends_at > starts_at)
- created_by uuid nullable (FK do auth.users, SET NULL przy usunięciu admina)
- created_at, updated_at timestamptz

Indeksy: idx_surveys_active(is_active, starts_at, ends_at), idx_surveys_created_by(created_by).

Trigger: trg_surveys_updated_at (BEFORE UPDATE) — aktualizuje updated_at.
Trigger audit: trg_audit_survey_change (AFTER INSERT/UPDATE/DELETE) — loguje survey.created/updated/deleted do audit_logs.

RLS:

- `surveys_read`: SELECT dla authenticated gdy is_active=true w przedziale czasowym LUB user ma surveys.read/surveys.manage
- `surveys_manage`: ALL dla authenticated z surveys.manage

### survey_questions

Pytania w ramach ankiety. Sortowane po sort_order.

- id uuid pk
- survey_id uuid not null (FK do surveys, CASCADE)
- question_text text not null
- question_type survey_question_type not null default 'text' (ENUM: text, single_choice, multiple_choice, rating)
- options jsonb default '[]' — lista opcji dla pytań choice
- sort_order integer not null default 0
- required boolean not null default true
- created_at timestamptz

Constraint: dla single_choice/multiple_choice, options musi mieć co najmniej 1 element.

RLS:

- `survey_questions_read`: SELECT gdy survey jest aktywny LUB user ma surveys.read
- `survey_questions_manage`: ALL dla authenticated z surveys.manage

### survey_responses

Jedna odpowiedź na użytkownika na ankietę.

- id uuid pk
- survey_id uuid not null (FK, CASCADE)
- user_id uuid not null (FK, CASCADE)
- submitted_at timestamptz not null default now()
- UNIQUE(survey_id, user_id) — gwarancja jednej odpowiedzi

RLS:

- `survey_responses_read_own`: SELECT gdy user_id = auth.uid() LUB user ma surveys.read/surveys.manage
- `survey_responses_insert_own`: INSERT gdy user_id = auth.uid() AND survey is_active AND nie ma jeszcze odpowiedzi

### survey_answers

Poszczególne odpowiedzi na pytania w ramach response.

- id uuid pk
- response_id uuid not null (FK do survey_responses, CASCADE)
- question_id uuid not null (FK do survey_questions, CASCADE)
- answer_text text — dla pytań typu text
- answer_options jsonb — dla single_choice (tablica z 1 elementem) i multiple_choice (tablica)
- rating_value integer CHECK 1-5 — dla pytań typu rating
- created_at timestamptz
- UNIQUE(response_id, question_id)

RLS:

- `survey_answers_read`: SELECT gdy response należy do usera LUB user ma surveys.read/surveys.manage
- `survey_answers_insert_own`: INSERT gdy response należy do usera

### Enum: survey_question_type

- text — odpowiedź tekstowa (textarea)
- single_choice — wybór jednej opcji (radio)
- multiple_choice — wybór wielu opcji (checkboxy)
- rating — ocena w skali 1-5 (gwiazdki)

### Funkcje RPC

- `list_surveys_with_stats(_limit integer DEFAULT 200)` — lista ankiet z liczbą pytań i odpowiedzi (dla admina)
- `get_survey_results(_survey_id uuid)` — wyniki ankiety: statystyki odpowiedzi, średnia ocen, rozkład (dla admina)
- `export_survey_csv(_survey_id uuid) -> text` — eksport odpowiedzi do CSV (dla admina)
- `get_user_survey_response(_survey_id uuid)` — odpowiedzi użytkownika na konkretną ankietę
- `submit_survey(_survey_id uuid, _answers jsonb) -> uuid` — atomowe złożenie ankiety z walidacją

### Uprawnienia (kategoria 'Ankiety')

- `surveys.read` — Odczyt ankiet: podgląd wszystkich ankiet i odpowiedzi
- `surveys.manage` — Zarządzanie ankietami: tworzenie, edycja, publikacja, usuwanie, przegląd odpowiedzi

Przypisane do: admin, super_admin

### Moduły systemowe

- `surveys_admin` (admin, route_path: /admin/settings/surveys) — panel zarządzania ankietami
- `surveys` (user, route_path: /surveys) — strona użytkownika do wypełniania ankiet

### Edge Function

- `survey-notify` — wysyłka e-mail do wszystkich aktywnych użytkowników o nowej ankiecie. Wywoływana przez panel admina (surveys.manage) po utworzeniu/aktywacji ankiety. Best-effort.

### Szablony e-mail

- `survey_new` — zmienne: {{title}}, {{description}}

---

### payment_events

Audit techniczny webhooków płatniczych. Kluczowe pola: `provider_key`, `external_event_id`, `event_type`, `status`, `payload`, `error_message`, `processed_at`.

RLS: SELECT wymaga `payments.events.read`.

### user_plan_entitlements

Uprawnienia użytkowników wynikające z płatności, subskrypcji albo nadania ręcznego. Kluczowe pola: `user_id`, `plan_id`, `source`, `provider_key`, `transaction_id`, `subscription_id`, `status`, `entitlement_keys`, `starts_at`, `expires_at`.

RLS: użytkownik widzi własne rekordy; admin z `payments.read` widzi wszystkie. Funkcja `get_active_entitlement_keys(_user_id)` zwraca aktywne entitlementy dla routingu modułów.

### api_keys

- id uuid pk
- owner_user_id uuid not null references `auth.users`
- name text not null
- key_prefix text not null
- key_hash text unique not null
- scopes text[] not null (`read`, `write`, `admin`)
- is_active boolean default true
- expires_at timestamptz nullable
- last_used_at timestamptz nullable
- revoked_at timestamptz nullable
- created_by uuid nullable
- created_at / updated_at timestamptz

RLS:

- użytkownik SELECT/INSERT/UPDATE własnych kluczy,
- `api.keys.read` lub `api.keys.manage` pozwala czytać wszystkie,
- `api.keys.manage` pozwala zarządzać cudzymi kluczami.

Pełny sekret klucza API nigdy nie jest zapisywany w DB. Backend generuje sekret `ac_<random>`, zapisuje SHA-256 w `key_hash`, a klientowi pokazuje pełny sekret tylko raz przy utworzeniu lub rotacji.

---

## Funkcje pomocnicze (`security definer`, `search_path = public`)

Funkcje aktualnie zarejestrowane w schemacie `public`:

- `has_role(_user_id uuid, _role app_role) -> boolean` — sprawdza pojedynczą rolę
- `is_admin(_user_id uuid) -> boolean` — `admin` lub `super_admin`
- `has_permission(_user_id uuid, _permission text) -> boolean` — przez `user_roles` ↔ `role_permissions` ↔ `permissions.code`
- `check_user_active(_user_id uuid) -> boolean` — `account_status='active' AND deleted_at IS NULL`
- `update_smtp_settings(...)` — jedyna ścieżka zapisu hasła SMTP (zapis do `vault.secrets`)
- `update_updated_at_column()` — generyczny trigger handler (podpięty pod `app_settings`, `webhooks`, `smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings`)
- `log_settings_change()` — trigger AFTER INSERT/UPDATE na `app_settings`; wpis do `audit_logs` (`settings.updated`) + `setting_history` (`setting_domain='app_settings'`)
- `audit_webhook_change()` — trigger AFTER INSERT/UPDATE/DELETE na `webhooks`; wpisy `webhook.created/updated/deleted` w `audit_logs` (z odredagowanym `secret_ref`)
- `normalize_webhook_secret_ref()` — trigger BEFORE INSERT/UPDATE OF `secret_ref` na `webhooks`; przenosi raw secret do `vault.secrets` i zostawia w kolumnie UUID
- `audit_table_change()` — generyczny trigger AFTER INSERT/UPDATE/DELETE na pełnowymiarowych tabelach ustawień (`smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings`); wpis do `audit_logs` + `setting_history` z `setting_domain = TG_TABLE_NAME` i `setting_key = NEW.id::text`. Pomija UPDATE bez realnych zmian (poza `updated_at`). Redaguje pola wrażliwe: `auth_providers.config`, `smtp_settings.password`.
- `log_audit_event(_action, _entity_type, _entity_id, _details, _ip_address) -> uuid` — kontrolowany INSERT do `audit_logs` z poziomu aplikacji dla akcji self-service (`user.login`, `user.logout`, `profile.updated`); waliduje encję aktora i odrzuca niedozwolone akcje.
- `log_audit_event_as(_actor_id, _action, _entity_type, _entity_id, _details, _ip_address) -> uuid` — kontrolowany INSERT dla zaufanych ścieżek `service_role` (Edge Functions) z jawnym aktorem.
- `audit_system_module_change()` — trigger AFTER UPDATE na `system_modules`; wpis `system_module.updated`.
- `audit_widgetlab_theme_import()` — trigger AFTER INSERT na `branding_themes` dla `source='widgetlab'`; wpis `branding_theme.imported`.
- `get_smtp_password_for_runtime() -> text` — odczyt hasła SMTP z `vault.secrets` dla Edge Functions
- `get_webhook_secret(_secret_ref text) -> text` — odczyt sekretu webhooka z `vault.secrets`
- `handle_new_user()` — handler dla `auth.users` AFTER INSERT (tworzy profile + nadaje rolę 'user')
- `get_public_tables()` — pomocnicze API dla Edge Function `db-management`
- `get_public_analytics_config()` — publiczny, bezpieczny odczyt konfiguracji GTM z `app_settings`
- `get_public_branding_theme_typography()` — publiczny, bezpieczny odczyt wyłącznie `fontFamily` aktywnego motywu z `branding_themes`
- `get_active_entitlement_keys(_user_id uuid) -> text[]` — aktywne entitlementy płatności dla bieżącego użytkownika lub admina z `payments.read`
- `prevent_last_auth_provider_disabled()` — trigger BEFORE UPDATE/DELETE na `auth_providers`; blokuje operację, gdy jej skutkiem byłoby 0 aktywnych providerów (`is_enabled = true`). SECURITY DEFINER. Dzielona przez UPDATE i DELETE blokada `pg_advisory_xact_lock(84224002)` jest pobierana przed zliczeniem, więc współbieżne mutacje są serializowane.
- `prevent_last_super_admin_loss()` — trigger BEFORE DELETE/UPDATE na `user_roles`; blokuje usunięcie lub zdegradowanie ostatniego konta `super_admin`. Dzielona przez DELETE i UPDATE blokada `pg_advisory_xact_lock(84224001)` jest pobierana przed zliczeniem, więc współbieżne mutacje są serializowane.
- `audit_api_key_change()` — trigger auditowy dla `api_keys`; zapisuje `api_key.created/updated/rotated/revoked/deleted` bez sekretów i bez `key_hash`.

---

## Triggery aktywne

W schemacie `public` aktywne są następujące triggery:

| Tabela                           | Trigger                                         | Kiedy                                | Funkcja                                 |
| -------------------------------- | ----------------------------------------------- | ------------------------------------ | --------------------------------------- |
| `app_settings`                   | `trg_app_settings_log`                          | AFTER INSERT/UPDATE                  | `log_settings_change()`                 |
| `app_settings`                   | `trg_app_settings_updated_at`                   | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `webhooks`                       | `trg_webhooks_audit`                            | AFTER INSERT/UPDATE/DELETE           | `audit_webhook_change()`                |
| `webhooks`                       | `trg_webhooks_normalize_secret_ref`             | BEFORE INSERT/UPDATE OF `secret_ref` | `normalize_webhook_secret_ref()`        |
| `webhooks`                       | `trg_webhooks_updated_at`                       | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `smtp_settings`                  | `trg_smtp_settings_audit`                       | AFTER INSERT/UPDATE/DELETE           | `audit_table_change()`                  |
| `smtp_settings`                  | `trg_smtp_settings_updated_at`                  | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `branding_settings`              | `trg_branding_settings_audit`                   | AFTER INSERT/UPDATE/DELETE           | `audit_table_change()`                  |
| `branding_settings`              | `trg_branding_settings_updated_at`              | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `auth_providers`                 | `trg_auth_providers_audit`                      | AFTER INSERT/UPDATE/DELETE           | `audit_table_change()`                  |
| `auth_providers`                 | `trg_auth_providers_updated_at`                 | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `auth_providers`                 | `trg_prevent_last_auth_provider_disabled`       | BEFORE UPDATE/DELETE                 | `prevent_last_auth_provider_disabled()` |
| `registration_settings`          | `trg_registration_settings_audit`               | AFTER INSERT/UPDATE/DELETE           | `audit_table_change()`                  |
| `registration_settings`          | `trg_registration_settings_updated_at`          | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `role_permissions`               | `trg_audit_role_permission_change`              | AFTER INSERT/DELETE                  | `audit_role_permission_change()`        |
| `system_modules`                 | `trg_audit_system_module_change`                | AFTER UPDATE                         | `audit_system_module_change()`          |
| `branding_themes`                | `trg_audit_widgetlab_theme_import`              | AFTER INSERT                         | `audit_widgetlab_theme_import()`        |
| `api_keys`                       | `trg_api_keys_updated_at`                       | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `api_keys`                       | `trg_audit_api_key_change`                      | AFTER INSERT/UPDATE/DELETE           | `audit_api_key_change()`                |
| `payment_providers`              | `trg_payment_providers_updated_at`              | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `payment_plans`                  | `trg_payment_plans_updated_at`                  | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `payment_provider_plan_mappings` | `trg_payment_provider_plan_mappings_updated_at` | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `payment_checkout_sessions`      | `trg_payment_checkout_sessions_updated_at`      | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `payment_transactions`           | `trg_payment_transactions_updated_at`           | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `payment_subscriptions`          | `trg_payment_subscriptions_updated_at`          | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `user_plan_entitlements`         | `trg_user_plan_entitlements_updated_at`         | BEFORE UPDATE                        | `update_updated_at_column()`            |
| `user_roles`                     | `trg_prevent_last_super_admin_loss`             | BEFORE DELETE/UPDATE                 | `prevent_last_super_admin_loss()`       |

Skutek dla UI: ręczne audytowanie operacji administracyjnych zostało usunięte (users/roles/modules/webhooks/widgetlab). Wpisy krytyczne powstają tylko przez backend/Edge/DB triggers.

---

## Vault secrets

Sekrety przechowywane poza `public` w `vault.secrets`:

- `smtp_password` — hasło SMTP. Tworzone/aktualizowane wyłącznie przez RPC `update_smtp_settings()`.
- `webhook_secret_<webhook_id>_<random>` — wzorzec nazewniczy dla sekretów webhooków po normalizacji. `webhooks.secret_ref` przechowuje UUID wpisu z `vault.secrets`.
- `ai_provider_<provider_id>` — API key providera AI. `ai_providers.secret_ref` przechowuje nazwę sekretu, nie plaintext.

Klient nigdy nie odczytuje wartości — używa widoków `*_safe` lub maskowanych odczytów.

---

## Widoki

- `auth_providers_safe` — `auth_providers` bez kolumny `config`.
- `smtp_settings_safe` — `smtp_settings` bez sekretów. Hasło zwracane jako stała maska po stronie aplikacji.

Widoki używają `security_invoker = true` (zgodnie z core regułą projektu).

---

## Storage buckets

- `branding` (public) — logo, favicon, custom assets motywu
- `avatars` (public) — awatary użytkowników (WebP 512x512)
- `backups` (private) — eksporty JSON wykonywane przez Edge Function `db-management`

---

## Seed data wymagane

- `permissions` (per moduł)
- `role_permissions` dla `super_admin`, `admin`, `user`
- `system_modules` — katalog modułów aplikacji, w tym `payments`, `payments_admin`, `api_admin`; tracking aktywacji przez `assigned_by`, `assigned_at`
- `auth_providers` — `email_password`, `google_oauth`, `mfa_totp`
- `email_templates` — komplet domyślnych szablonów
- `branding_settings` — pojedynczy rekord z domyślnymi tokenami
- `registration_settings` — pojedynczy rekord
- `app_settings` — m.in. `analytics.gtm_enabled`, `analytics.gtm_container_id`
- `payment_providers` — domyślnie `stripe` i `buymeacoffee`, wyłączone do czasu konfiguracji
- `app_setup_config` — pojedynczy rekord (z `is_initialized` ustawionym przez Setup Wizard)
- pierwszy `super_admin` — przez Setup Wizard

---

## Domain Schema: draws (planowany)

Encje domeny `domains/draws` opisane neutralnym słownikiem. Nazwy nie używają marek operatorów. Stan: planowane do migracji.

### draw_games

**Cel:** definicja abstrakcyjnego typu gry liczbowej.
**Pola kluczowe:** `id uuid pk`, `key text unique`, `name text`, `main_numbers_count int`, `main_numbers_min int`, `main_numbers_max int`, `special_numbers_count int`, `special_numbers_min int`, `special_numbers_max int`, `timezone text`, `is_active boolean`.
**Ownership:** dane referencyjne, zarządzane przez admin/backend.
**RLS:** SELECT dla authenticated, INSERT/UPDATE/DELETE przez backend/service_role.

### draw_results

**Cel:** wyniki losowań jako dane referencyjne.
**Pola kluczowe:** `id uuid pk`, `game_id uuid FK draw_games`, `draw_system_id bigint`, `draw_date timestamptz`, `main_numbers int[]`, `special_numbers int[]`, `source_type text`, `raw_payload jsonb`, `dedupe_key text unique`.
**Ownership:** systemowe, read-only dla użytkowników.
**RLS:** SELECT dla authenticated; INSERT/UPDATE przez backend.

### draw_result_tiers

**Cel:** stopnie wygranych dla wyniku.
**Pola kluczowe:** `id uuid pk`, `draw_result_id uuid FK draw_results`, `tier_code text`, `tier_label text`, `winners_count bigint`, `prize_amount numeric`, `currency text`.
**Ownership:** systemowe, powiązane z draw_results.
**RLS:** SELECT dla authenticated, dziedziczone przez FK do draw_results.

### draw_stats_snapshots

**Cel:** snapshot statystyczny dla zakresu czasowego.
**Pola kluczowe:** `id uuid pk`, `game_id uuid FK draw_games`, `snapshot_type text`, `date_from timestamptz`, `date_to timestamptz`, `frequency_json jsonb`, `hot_numbers jsonb`, `cold_numbers jsonb`, `summary_json jsonb`.
**Ownership:** systemowe, read-only.
**RLS:** SELECT dla authenticated; INSERT przez backend.

### generated_sets

**Cel:** wygenerowane zestawy liczb użytkownika.
**Pola kluczowe:** `id uuid pk`, `game_id uuid FK draw_games`, `user_id uuid FK profiles`, `generation_mode text`, `main_numbers int[]`, `special_numbers int[]`, `filters_json jsonb`, `ai_used boolean`, `disclaimer_shown boolean`.
**Ownership:** user-scoped.
**RLS:** owner CRUD; backend/service_role dla zbiorczych operacji.

### user_draw_journal

**Cel:** prywatny dziennik użytkownika (zestawy, koszty, wyniki).
**Pola kluczowe:** `id uuid pk`, `user_id uuid FK profiles`, `game_id uuid FK draw_games`, `title text`, `main_numbers int[]`, `special_numbers int[]`, `play_date timestamptz`, `cost numeric`, `win_amount numeric`, `status text`, `tags jsonb`, `notes text`.
**Ownership:** owner-scoped.
**RLS:** owner CRUD; export i delete przez backend z audytem.

### user_draw_favorites

**Cel:** ulubione zestawy liczb użytkownika.
**Pola kluczowe:** `id uuid pk`, `user_id uuid FK profiles`, `game_id uuid FK draw_games`, `label text`, `main_numbers int[]`, `special_numbers int[]`.
**Ownership:** owner-scoped.
**RLS:** owner CRUD.

### user_draw_transactions

**Cel:** transakcje finansowe powiązane z dziennikiem.
**Pola kluczowe:** `id uuid pk`, `journal_entry_id uuid FK user_draw_journal`, `user_id uuid FK profiles`, `amount numeric`, `type text`, `description text`.
**Ownership:** owner-scoped.
**RLS:** owner read/write.

### draw_imports

**Cel:** job importu CSV użytkownika.
**Pola kluczowe:** `id uuid pk`, `user_id uuid FK profiles`, `game_id uuid FK draw_games`, `import_type text`, `file_name text`, `status text`, `mapping_json jsonb`, `summary_json jsonb`, `error_count int`.
**Ownership:** owner-scoped, przetwarzany przez backend.
**RLS:** owner read; write tylko backend.

### draw_sync_jobs

**Cel:** job synchronizacji z zewnętrznym źródłem.
**Pola kluczowe:** `id uuid pk`, `game_id uuid FK draw_games`, `job_type text`, `trigger_type text`, `status text`, `date_from timestamptz`, `date_to timestamptz`, `records_created int`, `records_updated int`, `records_skipped int`, `error_message text`, `logs_json jsonb`.
**Ownership:** systemowe, uruchamiane przez backend.
**RLS:** read dla authenticated; write tylko backend/service_role.

### draw_ai_explanations

**Cel:** opis analityczny wygenerowany przez AI z disclaimerem.
**Pola kluczowe:** `id uuid pk`, `user_id uuid FK profiles`, `game_id uuid FK draw_games`, `generated_set_id uuid FK generated_sets`, `provider text`, `model text`, `prompt text`, `explanation text`, `disclaimer_shown boolean`, `consent_given boolean`.
**Ownership:** owner-scoped, generowany przez backend.
**RLS:** owner read/write; backend insert.

### Relacje kluczowe

- `draw_games 1:N draw_results`
- `draw_results 1:N draw_result_tiers`
- `draw_games 1:N draw_stats_snapshots`
- `draw_games 1:N generated_sets`
- `profiles 1:N generated_sets`, `user_draw_journal`, `user_draw_favorites`, `draw_imports`, `draw_ai_explanations`
- `generated_sets 1:N draw_ai_explanations`
- `user_draw_journal 1:N user_draw_transactions`

### Zasady schematu domenowego

- nazwy encji i kolumn neutralne wobec marek i operatorów,
- dane zewnętrznych operatorów przechowywane jako referencje, nie jako struktura produktu,
- RLS na wszystkich tabelach,
- trusted paths dla sync/import/AI,
- dziennik użytkownika owner-scoped z eksportem i usuwaniem,
- disclaimer obecny w generated_sets i draw_ai_explanations.

---

## Backlog zmian schematu (różnice względem DOMAIN_MODEL.md)

Tabele zaprojektowane, ale **jeszcze nie zaimplementowane w DB**:

### Operacje DB

- `maintenance_settings` — dedykowana tabela na tryb konserwacji (obecnie trzymane w `app_settings` jako klucz)

### Rdzeń produktu

- ~~`setting_history`~~ — **wdrożone** (tabela + triggery `log_settings_change` / `audit_table_change`).
- ~~`webhook_events`~~ — **wdrożone** (UI ładuje aktywne kody przez `useQuery`).
- ~~`system_modules`~~ — **wdrożone** (katalog modułów aplikacji, w tym moduły user/admin dla płatności i API).

### Brakujące pola w istniejących tabelach

- `profiles`: rename `theme_preference → preferred_theme`
- `audit_logs`: `target_user_id`, `user_agent`, `severity`; rename `user_id → actor_user_id`, `details → details_json`
- `groups`: `is_active`, `created_by`
- `user_groups`: `assigned_by`, `assigned_at`
- `notifications`: enum `type`
- `auth_providers`: `provider_code text pk` zamiast `id uuid pk`; `updated_by`
- `smtp_settings`: `reply_to_email`, `password_secret_ref`, `updated_by`
- `webhooks`: rename `url → target_url`, `events → subscribed_events_json`
- `webhook_logs`: `request_headers_json`, `duration_ms`, FK do `webhook_events.code`
- `setting_history`: indeks `(setting_domain, setting_key, changed_at desc)` dla szybkiego renderu sekcji „Historia zmian”

### Wdrożone po weryfikacji

- `profiles.locale` — już wdrożone (domyślny język profilu)
- `profiles.account_status` — już wdrożone jako enum `profile_account_status`
- `rate_limits` — już wdrożone jako wspólna tabela limitera + RPC `claim_rate_limit(...)`

### Brakujące funkcje DB

- ~~`log_audit_event(...)`~~ — **wdrożone** (C-03; obecnie zawężone do self-service `authenticated`).
- ~~`get_smtp_password_for_runtime()`~~ — **wdrożone**.
- ~~`get_webhook_secret(text)`~~ — **wdrożone**.

### Brakujące hardening kroki

- ~~usunięcie policy `audit_logs INSERT` dla zwykłych usersów (C-03)~~ — **wdrożone**.
- ~~podpięcie zdefiniowanych funkcji trigger (`audit_webhook_change`, `normalize_webhook_secret_ref`, `log_settings_change`) jako AFTER triggers~~ — **wdrożone** (+ `audit_table_change`, `audit_system_module_change`, `audit_widgetlab_theme_import`).
- ~~INSERT do `webhook_logs` przez `service_role` (Edge Function) zamiast roli `authenticated`/`is_admin`~~ — **wdrożone**.
- migracja `audit_logs.ip_address` → `inet`, dodanie `user_agent`, `target_user_id`, `severity`.

---

## AI Providers — Phase 12 (2026-05-19)

Migracje: `20260519130000` – `20260519134000`.

### Tabele

#### `ai_providers`

Główna tabela konfiguracji dostawców AI. Kolumna `secret_ref` przechowuje nazwę sekretu w Vault (format `ai_provider_<id>`). Od migracji `ai_provider_changes` klient pobiera ustawienia przez Edge z `ai.providers.read`. Bezpośredni odczyt tabeli jest niedostępny dla `anon` i `authenticated`.

Kluczowe pola: `provider_type` (CHECK), `status` (CHECK), `is_enabled`, `last_connection_status`, `last_models_sync_at`, `last_pricing_sync_at`, `secret_ref`.

Provider types: `openai_native`, `openai_compatible`, `anthropic_native`, `google_native`, `azure_openai`, `local_runtime`, `custom`.

Statusy: `draft`, `connected`, `degraded`, `sync_failed`, `disabled`, `quota_warning`, `quota_exceeded`, `secret_missing`, `unsupported`.

#### `ai_provider_models`

Modele przypisane do providera (synk z API lub ręcznie). UNIQUE `(provider_id, model_id)`. RLS: SELECT wymaga `ai.providers.read`.

#### `ai_model_pricing`

Cenniki według modelu i `unit_type`. Przy synchronizacji ze znanym kursem `price_pln = price * fx_rate`. Ręczne stawki mają `source='manual'` i nie przechowują przeliczenia. Przy rezerwacji `ai_price_quote` dobiera kurs na dzień wywołania. RLS: SELECT wymaga `ai.pricing.read`.

#### `ai_provider_budgets`

Budżety per provider/period. UNIQUE `(provider_id, period)`. RLS: SELECT wymaga `ai.budget.manage`.

#### `ai_provider_usage_snapshots`

Snapshoty użycia. Tylko INSERT przez Edge Function (service_role). RLS: SELECT wymaga `ai.providers.read`.

#### `ai_provider_sync_jobs`

Historia synchronizacji. Typy zadań: `test_connection`, `sync_models`, `sync_pricing`, `sync_limits`, `sync_usage`, `sync_fx_rates`, `sync_all`. Statusy: `pending`, `running`, `success`, `failed`, `partial`. Po migracji `ai_diagnostics` odczyt przez Edge pomija surowe komunikaty błędów.

#### `fx_rates`

Kursy walut do PLN. Źródło: NBP API. UNIQUE `(base_currency, quote_currency, rate_date, source)`. RLS: SELECT wymaga `ai.pricing.read`.

### Widok: `ai_providers_safe`

`security_invoker = on`. Widok dla Edge pomija `secret_ref`, zwraca `has_secret boolean`, filtruje `config` przez `safe_ai_config` i zastępuje komunikaty połączenia bezpiecznym opisem.

### Vault helper functions (service_role only)

- `upsert_ai_provider_secret(provider_id, secret)` — zapisuje/aktualizuje API key w Vault, ustawia `secret_ref`
- `get_ai_provider_api_key_for_runtime(provider_id)` — zwraca odszyfrowany klucz (backend tylko)
- `delete_ai_provider_secret(provider_id)` — usuwa sekret przy usuwaniu providera

Wszystkie: `SECURITY DEFINER`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO service_role`.

### Permissiony (kategoria `ai`)

`ai.providers.read`, `ai.providers.manage`, `ai.providers.test`, `ai.providers.sync`, `ai.providers.delete`, `ai.pricing.read`, `ai.budget.manage` — wszystkie przyznane `super_admin`. Brak domyślnych grantów dla `admin`.
