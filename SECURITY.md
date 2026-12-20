# SECURITY.md

## Cel

Zdefiniować minimalne, obowiązkowe standardy bezpieczeństwa dla Predikty.

## Zasada nadrzędna

Każda krytyczna akcja musi być:

- autoryzowana,
- walidowana po backendzie,
- zgodna z permissions,
- zgodna z RLS,
- audytowana.

Reguły prawno-compliance dla Predikty są opisane w `LEGAL_COMPLIANCE.md` i są traktowane jako twarde wymagania produktowe oraz bezpieczeństwa.

## Egzekucja bezpieczeństwa

- egzekwuje realne reguły bezpieczeństwa,
- wdraża backend checks i triggery DB,
- wdraża RLS,
- wdraża audit,
- maskuje sekrety,
- testuje edge case’y,
- projektuje ostrzeżenia i confirm dialogi dla akcji krytycznych.

## Krytyczne reguły nieprzekraczalne

- nie wolno utracić ostatniego super_admina — egzekwowane przez trigger DB `trg_prevent_last_super_admin_loss` z transakcyjną blokadą advisory przed zliczeniem,
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania — egzekwowane przez trigger DB `trg_prevent_last_auth_provider_disabled` z odrębną transakcyjną blokadą advisory przed zliczeniem,
- maintenance mode nie może zablokować admina,
- sekrety SMTP i webhooków nie mogą wracać do klienta,
- audit log nie może być swobodnie modyfikowany z UI,
- krytyczne operacje nie mogą polegać tylko na kliencie,
- aktor niebędący `super_admin` nie może mutować konta `super_admin` (reset hasła, zmiana roli, zmiany statusu, grup) — egzekwowane przez edge function `admin-users`.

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

#### Polityka sesji

- Sprawdzaj `get_session_policy()` z tokenem użytkownika przed chronioną operacją z użyciem klienta serwerowego. Błąd, niekompletna polityka, brak poziomu AAL oraz nieaktywny lub usunięty profil wykluczają dostęp. Po zmianie konta lub tokenu pobierz decyzję ponownie.
- Przy braku oświadczenia 18+ wymagaj daty urodzenia i jawnego potwierdzenia, także po OAuth i przerwanej rejestracji. `POST /api/auth/confirm-age` ustala właściciela z tokenu. Daty nie zapisuj w bazie ani w logach. Bramkę przed obszarem gier zachowaj osobno.
- Gdy obowiązuje MFA, wymagaj AAL2 oraz zweryfikowanego TOTP. Pozostaw dostęp do konfiguracji i weryfikacji czynnika w Auth. `set_mfa_setting` sprawdza uprawnienia superadministratora oraz bieżącą politykę wewnątrz blokady, także przy wyłączaniu MFA. Trigger `guard_mfa_settings` chroni zarówno stary, jak i nowy klucz ustawienia.
- PostgREST wywołuje `enforce_session_policy()` przed operacjami użytkownika. Przy nowej ścieżce poza PostgREST sprawdź politykę niezależnie. Dla Storage i prywatnych subskrypcji Realtime służy do tego `session_access_allowed()` w RLS. Powiadomienia, webhooki i ustawienia publikują przez `realtime_refresh` wyłącznie sygnał do ponownego odczytu.
- Edycja CMS, moderacja opinii i obsługa zgłoszeń wymagają `settings.read` oraz `settings.manage`. Nie wydawaj zgłoszeń anonimowych na podstawie samej zgodności adresu e-mail z kontem. Potwierdź tożsamość zgłaszającego odrębnie.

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

### Webhook abuse / SSRF

Ryzyko:

- nadużycie test dispatch
- przeciek endpointów
- użycie webhooka do trafienia w wewnętrzne usługi Docker (SSRF)

Kontrole:

- permissions
- timeout
- retry limit
- logs
- `evaluateWebhookUrlSafety()` w `dispatchToWebhook` — odrzuca schematy inne niż `http(s)`, adresy loopback/prywatne/link-local IPv4+IPv6 (w tym `169.254.169.254`), hosty bez FQDN i `*.internal`/`*.local`; nieobchodzalne nawet przy bezpośrednim INSERT do tabeli

### Eskalacja ról przez reset hasła

Ryzyko:

- `admin` resetuje hasło konta `super_admin` i przejmuje pełnię uprawnień

Kontrole:

- `ensureActorMayMutateTarget` w edge function `admin-users` — aktor niebędący `super_admin` otrzymuje `403` przy jakiejkolwiek mutacji konta `super_admin`

## Audit log — kontrakt zapisu (po hardeningu 2026-06-09)

Tabela `public.audit_logs` nie ma już polityki `INSERT` dla roli `authenticated`. Wpisy mogą trafić do dziennika wyłącznie kontrolowanymi, zaufanymi ścieżkami:

1. **Funkcja `public.log_audit_event(_action, _entity_type, _entity_id, _details, _ip_address)`** — `SECURITY DEFINER`, ale dla roli `authenticated` dopuszcza wyłącznie akcje self-service:
   - `user.login`
   - `user.logout`
   - `profile.updated`

   Dodatkowo funkcja egzekwuje spójność aktora (`entity_id` bieżącego użytkownika), walidację payloadu (`details` jako obiekt JSON) i ignoruje klientowski `_ip_address`.

2. **Triggery DB (SECURITY DEFINER)**:
   - `log_settings_change` na `app_settings` — pisze do `audit_logs` (`action='settings.updated'`) i `setting_history` (`setting_domain='app_settings'`).
   - `audit_webhook_change` + `normalize_webhook_secret_ref` na `webhooks` — pisze `webhook.created/updated/deleted` i przenosi raw secret do `vault.secrets`.
   - `audit_table_change` na `smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings` — generyczny audyt + zapis do `setting_history` (`setting_domain = TG_TABLE_NAME`, `setting_key = NEW.id::text`).
   - `audit_system_module_change` na `system_modules` — wpis `system_module.updated`.
   - `audit_widgetlab_theme_import` na `branding_themes` (`source='widgetlab'`) — wpis `branding_theme.imported`.
   - `audit_role_permission_change` na `role_permissions` — wpisy `permission.granted` / `permission.removed`.

3. **Funkcja `public.log_audit_event_as(_actor_id, ...)`** — `SECURITY DEFINER`, dostępna tylko dla `service_role`; używana przez Edge Functions zapisujące audit z jawnym aktorem.

4. **Funkcja `public.record_restore_drill_audit(...)`** — `SECURITY DEFINER`, dostępna wyłącznie dla `service_role`; używa advisory locka per `run_id`, atomowo waliduje sekwencję `started` → `succeeded|failed` i zapisuje zredagowany raport z `user_id = NULL`, `details.system_actor = 'restore_drill_worker'` oraz bez IP lub kluczy. Ponowienie pojedynczego `started` bez terminalnego wpisu oraz identycznego terminalnego działania i `details` jest idempotentne; każde odmienne przejście jest odrzucane.

5. **Zaufane inserty backend/Edge** — np. `admin-users` oraz `dispatch-webhook` zapisują zdarzenia przez klienta service-level po przejściu własnych guardów autoryzacji.

Migracja `20260824220000_revoke_direct_audit_log_insert.sql` dodatkowo odbiera tabelowe `INSERT` rolom `anon` i `authenticated`; nie zmienia uprawnień `service_role` ani `EXECUTE` zaufanych funkcji.

UI nie wykonuje już ręcznego audytu operacji administracyjnych (`AdminUsers`, `AdminRoles`, `AdminModules`, test dispatch webhooka, import WidgetLab) — źródłem prawdy są trusted paths backend/DB. Dzięki migracji cleanup triggerów (`20260609231000`) usunięto też historyczne duplikaty wpisów.

Akcje audytowane przez edge function `admin-users` (bezpośredni INSERT do `audit_logs` z IP requestera):

- `user.status_changed` — każda zmiana statusu (activate/deactivate/suspend/soft_delete/restore)
- `user.role_changed` — zmiana roli (`update_user_role`), z `previous_roles` i `new_role` w `details`
- `user.groups_changed` — zmiana grup (`assign_groups`)
- `user.password_reset` — reset hasła przez administratora
- `user.bulk_role_changed` / `user.bulk_groups_changed` — operacje masowe

### Pola redagowane przez `audit_table_change`

Trigger usuwa wrażliwe klucze z `old_value`/`new_value` przed zapisem zarówno do `audit_logs.details`, jak i do `setting_history`:

| Tabela           | Pole pomijane | Powód                                                                                                                       |
| ---------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `auth_providers` | `config`      | Może zawierać `client_secret` / inne dane uwierzytelniające dostawców OAuth.                                                |
| `smtp_settings`  | `password`    | Hasło SMTP nie jest trzymane w tej kolumnie (Vault), ale trigger zachowuje gwardię na wypadek przyszłych migracji schematu. |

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
- backupi aplikacyjne powinny zawierać `signature.json` (HMAC-SHA256 `checksums.json`, klucz `BACKUP_SIGNING_KEY` albo `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`).
- Domyślną kopię może ustawić aktywny `super_admin` dla zgodnej pary wersji aplikacji i schematu. `set_default_backup_template` zmienia wybór i zapisuje audyt atomowo. Usunięcie domyślnej kopii jest zabronione.
- Tylko harmonogram może utworzyć kopię `source_kind=scheduled`. Retencja lokalna wymaga potwierdzenia pochodzenia i metadanych. Zachowuje domyślne kopie oraz trzy najnowsze kwalifikujące się kopie każdego profilu. Przy usuwaniu serwer ponownie sprawdza stan rekordu.

### Zadania cykliczne

Zadania losowań, kopii i kursów walut używają poświadczeń `predikta-scheduler` z rolą `anon`, ważnych do 300 sekund, bez `sub`, `aal` i `session_id`. PostgREST weryfikuje podpis, a `get_scheduler_actor` sprawdza zakres operacji, czas ważności i aktywnego superadministratora wskazanego do audytu. Przy odmowie przerwij zadanie. Nie zapisuj poświadczenia w logach. Raporty z próbnego odtworzenia mają odrębne uwierzytelnienie.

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
- Nigdy nie trafia do frontendu ani do buildu Vite.
- Operacje wymagające uprawnień service role są realizowane wyłącznie przez admincore-api po stronie serwera.

### Runtime connection secrets

- Aktywna konfiguracja połączenia z Supabase (URL, anon key, service role key) jest przechowywana poza DB.
- Sekret `service_role_key` jest szyfrowany kluczem `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` w pliku runtime config po stronie serwera.
- Klucz szyfrowania musi być ustawiony jako zmienna środowiskowa Docker — nigdy nie może być commitowany do repozytorium.

### Pliki `.env`

- `.env` nie może być źródłem prawdy w repo.
- `deploy/.env.example` i `deploy/.env.template` mogą zawierać wyłącznie placeholdery.
- jeśli repo historycznie śledziło `.env`, samo dodanie wpisu do `.gitignore` nie usuwa go z historii ani z indeksu git.

### Zakazy dla dokumentacji i zewnętrznych narzędzi

- Żaden plik wiedzy ani konfiguracja zewnętrznego narzędzia nie może zawierać `service_role_key`, `client_secret` OAuth, hasła SMTP ani webhook secret.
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
- `POSTGRES_PASSWORD_URI` (wartość pochodna, URL-encoded)
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`
- `DASHBOARD_PASSWORD`
- `PG_META_CRYPTO_KEY`
- `LOGFLARE_PUBLIC_ACCESS_TOKEN`
- `LOGFLARE_PRIVATE_ACCESS_TOKEN`
- `SMTP_PASS`
- `GOTRUE_EXTERNAL_GOOGLE_SECRET`

Żadna z tych wartości nie może trafić do repo w realnej postaci.

Procedura rotacji i walidacji po incydencie: [docs/ops/ADMINCORE_SECRET_ROTATION_RUNBOOK.md](docs/ops/ADMINCORE_SECRET_ROTATION_RUNBOOK.md).

### AI Providers — sekrety i permissiony

API keys providerów AI są przechowywane w Supabase Vault (`vault.secrets`) — nigdy jako plaintext w tabeli.

- `ai_providers.secret_ref` zawiera tylko nazwę sekretu vault (`ai_provider_<uuid>`), nie wartość klucza.
- UI pobiera dane przez Edge. Widok `ai_providers_safe` pomija `secret_ref`, udostępnia `has_secret boolean` i ogranicza `config` do dozwolonych pól. Bezpośredni odczyt dostawców, widoku i historii synchronizacji przez klienta jest zabroniony. Nie przyjmuj `extra_headers` ani nie odsyłaj surowych błędów połączenia.
- `get_ai_provider_api_key_for_runtime()` — SECURITY DEFINER, dostępna tylko dla `service_role`.
- `upsert_ai_provider_secret()` i `delete_ai_provider_secret()` — SECURITY DEFINER, `service_role` only.
- Zmiany dostawcy i rotacje kluczy przechodzą przez Edge `ai-providers` i RPC `mutate_ai_provider`. Błąd audytu wycofuje zmianę dostawcy, klucza i budżetu. Zmiana limitów, ostrzeżeń, reakcji na przekroczenie, waluty istniejącego dostawcy lub trybu rozliczeń wymaga `ai.budget.manage`.
- Do ręcznej zmiany stawek używaj `replace_ai_model_pricing` z uprawnieniem `ai.pricing.manage`, a do zmiany kolejności modeli `reorder_ai_models` z `ai.models.manage`. Wywołuj te RPC wyłącznie po stronie serwera. Każde z nich sprawdza prawo aktora i zapisuje audyt w tej samej transakcji. Przy braku potwierdzenia odczytaj aktualny stan przed ponowieniem. Pusty cennik oznacza usunięcie wszystkich stawek danego modelu.
- Audit log dla operacji AI redaguje pola `api_key`, `secret`, `password`, `token`.
- Permissiony wymagane: `ai.providers.read` (odczyt), `ai.providers.manage` (create/update), `ai.providers.test` (test), `ai.providers.sync` (sync), `ai.providers.delete` (delete). Brak domyślnych grantów dla roli `admin`.
- `user` nie ma dostępu do żadnych tabel AI (brak grant w RLS policies).

## Product Compliance Rules

Zasady produktowe dla Predikty, wynikające bezpośrednio z `LEGAL_COMPLIANCE.md`.

### Tożsamość produktu

- Predikta nie jest operatorem hazardu.
- Predikta nie sprzedaje kuponów, nie przyjmuje stawek i nie gwarantuje wygranych.
- Struktura produktu nie używa nazw operatorów, marek ani nazw własnych gier.
- Nazwy własne gier (Lotto, Eurojackpot, Mini Lotto itp.) mogą być używane w treści informacyjnej UI na podstawie art. 156 p.w.p. — użytkownicy muszą wiedzieć, czego dotyczą dane. Logo, kolorystyka i identyfikacja wizualna operatorów są zakazane.
- Nazwy modułów, folderów, tras, seedów, assetów i tekstów UI muszą być neutralne.

### Generator i AI

- Generator i AI explanation wymagają widocznego disclaimera.
- AI output nie może zawierać obietnic skuteczności.
- Zgoda na AI obejmuje jedno wysłanie danych, także w panelu administratora. Zmiana gry lub zestawu unieważnia zgodę. Po wysłaniu, również po HTTP 429, nie ponawiaj żądania u żadnego dostawcy bez nowej zgody.
- Rezerwuj środki przed płatnym wywołaniem. Limit w PLN ma pierwszeństwo. Brak wyceny blokuje płatne wywołanie. Niepełne liczniki lub brak potwierdzenia rozliczenia pozostawiają rezerwację do końca miesiąca w `Europe/Warsaw`. Klucz idempotencji chroni przed ponownym przyjęciem żądania tego samego użytkownika przez 24 godziny.

### Compliance shell

- Obszary związane z grami liczbowymi wymagają bramki 18+.
- Cookies consent banner z równą widocznością opcji akceptacji i odrzucenia.
- Stopka aplikacji z linkami do regulaminu, polityki prywatności, polityki cookies, kontaktu i informacji o odpowiedzialnej grze.
- Klauzula braku powiązania z operatorami widoczna tam, gdzie pojawiają się nazwy gier.

### Reklamy i integracje

- Zakaz reklam hazardowych, bukmacherskich i afiliacyjnych z operatorami gier.
- Zakaz integracji z podmiotami obsługującymi hazard/kasyna.

### Dane użytkownika

- Użytkownik ma prawo do eksportu wszystkich swoich danych.
- Użytkownik ma prawo do pełnego usunięcia konta i danych (nie tylko deaktywacji).
- Dane dziennika i zachowań są traktowane jako dane wrażliwe etycznie.

## Domain `draws` Safety Checks

Dodatkowe kontrole bezpieczeństwa dla pierwszej domeny biznesowej:

- sync i import wyłącznie przez trusted backend paths,
- sekrety dostępu do zewnętrznych API nigdy nie trafiają do klienta,
- AI consent wymagany przed generowaniem explanation,
- journal data owner-scoped z RLS,
- eksport i usunięcie danych użytkownika dostępne przez backend,
- wszystkie teksty UI i nazwy encji zweryfikowane przeciw `LEGAL_COMPLIANCE.md`.
