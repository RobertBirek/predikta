# SECURITY.md

## Cel
Zdefiniować minimalne, obowiązkowe standardy bezpieczeństwa dla Core Admin Panel.

## Zasada nadrzędna
Każda krytyczna akcja musi być:
- autoryzowana,
- walidowana po backendzie,
- zgodna z permissions,
- zgodna z RLS,
- audytowana.

## Kontrakt Lovable / Codex w bezpieczeństwie

### Lovable
- pokazuje skutki akcji krytycznych,
- projektuje ostrzeżenia,
- projektuje confirm dialogi,
- nie powinien upraszczać UX bezpieczeństwa.

### Codex
- egzekwuje realne reguły bezpieczeństwa,
- wdraża backend checks,
- wdraża RLS,
- wdraża audit,
- maskuje sekrety,
- testuje edge case’y.

## Krytyczne reguły nieprzekraczalne
- nie wolno utracić ostatniego super_admina,
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania,
- maintenance mode nie może zablokować admina,
- sekrety SMTP i webhooków nie mogą wracać do klienta,
- audit log nie może być swobodnie modyfikowany z UI,
- krytyczne operacje nie mogą polegać tylko na kliencie.

## Obszary krytyczne
- auth providers
- role i permissions
- statusy użytkowników
- SMTP
- webhooks
- maintenance mode
- custom CSS
- audit log

## Wymagania minimalne

### Auth
- email/password
- Google OAuth
- MFA/TOTP
- reset hasła
- blokada loginu dla suspended i deleted

### Access control
- RLS włączone
- backend permission checks
- brak zaufania do samego UI

### Secrets
- sekrety przechowywane po stronie backendowej
- odczyt maskowany
- brak pełnych wartości w audit logu i setting history

### Audit
Obowiązkowo logować:
- zmiany users
- zmiany statusów
- zmiany ról i permissions
- zmiany settings
- zmiany SMTP
- zmiany providerów
- zmiany webhooków
- maintenance mode
- aktywację motywu

## Model zagrożeń

### Błędna konfiguracja auth
Ryzyko:
- system bez ścieżki logowania

Kontrole:
- validation
- safety rules
- audit

### Nadużycie uprawnień
Ryzyko:
- UI ukrywa akcję, ale backend pozwala

Kontrole:
- backend checks
- RLS
- denied access tests

### Self-lockout
Ryzyko:
- admin traci własny dostęp
- ginie ostatni super_admin

Kontrole:
- self-lockout prevention
- last super_admin protection

### Wyciek sekretów
Ryzyko:
- SMTP password lub webhook secret wraca do klienta

Kontrole:
- masked reads
- backend-only handling
- safe history

### Niebezpieczny custom CSS
Ryzyko:
- ukrywanie ważnych elementów
- psucie czytelności

Kontrole:
- ostrzeżenie
- review
- audit

### Webhook abuse
Ryzyko:
- nadużycie test dispatch
- przeciek endpointów

Kontrole:
- permissions
- timeout
- retry limit
- logs

## Audit log — kontrakt zapisu (po C-03)

Tabela `public.audit_logs` nie ma już polityki `INSERT` dla roli `authenticated`. Wpisy mogą trafić do dziennika **wyłącznie dwiema drogami**:

1. **Funkcja `public.log_audit_event(_action, _entity_type, _entity_id, _details, _ip_address)`** — `SECURITY DEFINER`, autorem wpisu jest `auth.uid()` z momentu wywołania. EXECUTE nadane roli `authenticated`. Używana z UI przez helper `auditSafe(...)` (`src/features/shared/helpers/audit.ts` → `src/lib/auditLog.ts`).
2. **Triggery DB (SECURITY DEFINER)**:
   - `log_settings_change` na `app_settings` — pisze do `audit_logs` (`action='settings.updated'`) i `setting_history` (`setting_domain='app_settings'`).
   - `audit_webhook_change` + `normalize_webhook_secret_ref` na `webhooks` — pisze `webhook.created/updated/deleted` i przenosi raw secret do `vault.secrets`.
   - `audit_table_change` na `smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings` — generyczny audyt + zapis do `setting_history` (`setting_domain = TG_TABLE_NAME`, `setting_key = NEW.id::text`).

UI nie wykonuje już ręcznego `auditSafe('settings.updated', ...)` dla zmian objętych triggerami (SMTP, Auth Providers toggle, app_settings via SettingsPage) — eliminacja duplikatów.

### Pola redagowane przez `audit_table_change`
Trigger usuwa wrażliwe klucze z `old_value`/`new_value` przed zapisem zarówno do `audit_logs.details`, jak i do `setting_history`:

| Tabela | Pole pomijane | Powód |
|---|---|---|
| `auth_providers` | `config` | Może zawierać `client_secret` / inne dane uwierzytelniające dostawców OAuth. |
| `smtp_settings` | `password` | Hasło SMTP nie jest trzymane w tej kolumnie (Vault), ale trigger zachowuje gwardię na wypadek przyszłych migracji schematu. |

`webhooks.secret_ref` jest analogicznie usuwany z `details` przez `audit_webhook_change` (zostaje tylko fakt zmiany, bez UUID-a sekretu w Vault).

### Setting history — kontrakt
Tabela `public.setting_history` ma RLS: tylko admin SELECT. Brak polityk INSERT/UPDATE/DELETE — wpisy powstają **wyłącznie** przez triggery wymienione wyżej.

`setting_domain` identyfikuje tabelę źródłową, `setting_key`:
- dla `app_settings` → `app_settings.key`
- dla pełnowymiarowych tabel ustawień → `id` rekordu jako tekst.



## Testy bezpieczeństwa MVP
- user nie czyta cudzych profili
- user nie czyta cudzych notifications
- admin bez permission nie wykonuje akcji krytycznych
- suspended user nie loguje się
- deleted user nie loguje się
- nie można wyłączyć wszystkich metod logowania
- nie można usunąć ostatniego super_admina
- maintenance nie blokuje admina
- sekrety nie wracają do klienta

## Dodatkowe zasady bezpieczeństwa dla DB Operations

### Runtime config
- aktywne sekrety połączeń nie mogą być przechowywane wyłącznie w bazie,
- aktywny runtime config musi być trzymany poza DB,
- odczyt konfiguracji do UI jest maskowany.

### Backup security
- backupi muszą mieć checksums,
- restore może wykonywać tylko uprawniony administrator,
- restore i migration są akcjami destrukcyjnymi,
- backup download powinien być autoryzowany i logowany,
- jeśli backup zawiera storage export, pliki muszą być traktowane jako dane wrażliwe.

### Restore safety
- obowiązkowy preflight,
- obowiązkowe compatibility checks,
- obowiązkowy audit log,
- obowiązkowe potwierdzenie dla restore destrukcyjnego.

### Migration safety
- migracja wymaga walidacji źródła i celu,
- cutover musi być kontrolowany,
- należy przewidzieć rollback guidance,
- przy zmianie środowiska auth użytkownicy mogą wymagać ponownego logowania.

## Sekrety i zmienne środowiskowe

### service_role_key — backend-only
- `SUPABASE_SERVICE_ROLE_KEY` jest wyłącznie zmienną serwerową (admincore-api, Docker env).
- Nigdy nie trafia do frontendu, buildu Vite ani Lovable Project Knowledge.
- Operacje wymagające uprawnień service role są realizowane wyłącznie przez admincore-api po stronie serwera.

### Runtime connection secrets
- Aktywna konfiguracja połączenia z Supabase (URL, anon key, service role key) jest przechowywana poza DB.
- Sekret `service_role_key` jest szyfrowany kluczem `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` w pliku runtime config po stronie serwera.
- Klucz szyfrowania musi być ustawiony jako zmienna środowiskowa Docker — nigdy nie może być commitowany do repozytorium.

### Pliki `.env`
- `.env` nie może być źródłem prawdy w repo.
- `deploy/.env.example` i `deploy/.env.template` mogą zawierać wyłącznie placeholdery.
- jeśli repo historycznie śledziło `.env`, samo dodanie wpisu do `.gitignore` nie usuwa go z historii ani z indeksu git.

### Lovable Project Knowledge — zakazy
- Lovable Project Knowledge nie może zawierać `service_role_key`, `client_secret` OAuth, hasła SMTP ani webhook secret.
- `client_id` OAuth jest publiczny i może być zawarty w dokumentacji — `client_secret` NIE.

### Backup / restore / migration — operacje destrukcyjne
- Backend musi weryfikować uprawnienia przed każdą operacją (admin-only).
- Każda operacja musi być zalogowana w audit log.
- UI musi prezentować confirm dialog z opisem skutków i informacją o odwracalności.

## Checklista sekretów dla deploy/ops

- `JWT_SECRET`
- `ANON_KEY`
- `SERVICE_ROLE_KEY`
- `POSTGRES_PASSWORD`
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`
- `DASHBOARD_PASSWORD`
- `PG_META_CRYPTO_KEY`
- `LOGFLARE_PUBLIC_ACCESS_TOKEN`
- `LOGFLARE_PRIVATE_ACCESS_TOKEN`
- `SMTP_PASS`
- `GOTRUE_EXTERNAL_GOOGLE_SECRET`

Żadna z tych wartości nie może trafić do repo w realnej postaci.

### AI Providers — sekrety i permissiony

API keys providerów AI są przechowywane w Supabase Vault (`vault.secrets`) — nigdy jako plaintext w tabeli.

- `ai_providers.secret_ref` zawiera tylko nazwę sekretu vault (`ai_provider_<uuid>`), nie wartość klucza.
- Widok `ai_providers_safe` wyklucza `secret_ref`; eksponuje `has_secret boolean` — jedyna ścieżka dla UI.
- `get_ai_provider_api_key_for_runtime()` — SECURITY DEFINER, dostępna tylko dla `service_role`.
- `upsert_ai_provider_secret()` i `delete_ai_provider_secret()` — SECURITY DEFINER, `service_role` only.
- Wszystkie zapisy i rotacje kluczy przechodzą przez Edge Function `ai-providers` (service_role client).
- Audit log dla operacji AI redaguje pola `api_key`, `secret`, `password`, `token`.
- Permissiony wymagane: `ai.providers.read` (odczyt), `ai.providers.manage` (create/update), `ai.providers.test` (test), `ai.providers.sync` (sync), `ai.providers.delete` (delete). Brak domyślnych grantów dla roli `admin`.
- `user` nie ma dostępu do żadnych tabel AI (brak grant w RLS policies).
