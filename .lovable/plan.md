

## Cel

Zsynchronizować pliki wiedzy `.md` (głównie `DB_SCHEMA.md`, w mniejszym stopniu `CHANGELOG.md`) z faktycznym stanem bazy produkcyjnej po zaaplikowaniu migracji P0 + Phase 2. Dokumentacja obecnie opisuje "docelowy" schemat z DB_SCHEMA, ale produkcyjna baza ma inne nazwy kolumn, brak niektórych pól i dodatkowe (legacy) pola.

## Główne rozbieżności wykryte

### 1. `profiles` — brakuje wielu pól z dokumentu, są dodatkowe legacy
- DB ma: `theme_preference` (zamiast `preferred_theme`), `address`, `billing_address`, `billing_city`, `billing_postal_code`, `billing_country`
- DB **nie ma**: `address_line_1`, `address_line_2`, `locale`, `last_login_at`
- `account_status` jest `text` (nie enum `account_status`)

### 2. `audit_logs` — inne nazwy kolumn
- DB ma: `user_id` (zamiast `actor_user_id`), `details` (zamiast `details_json`), `ip_address` jako `text` (nie `inet`)
- DB **nie ma**: `target_user_id`, `user_agent`, `severity`

### 3. `app_settings` — zupełnie inny model
- DB ma: `key`, `value` (jsonb), `description`, brak `value_type`, `is_public`, `is_sensitive`, `updated_by`
- Trigger `log_settings_change` wpisuje do `setting_history` z polami: `setting_key`, `old_value`, `new_value`, `changed_by`, `source` (a nie `setting_domain`/`previous_value_json`/`new_value_json`)

### 4. `setting_history` — inne nazwy kolumn niż w DB_SCHEMA
- DB realnie ma: `setting_key`, `old_value`, `new_value`, `changed_by`, `source`
- DB_SCHEMA mówi: `setting_domain`, `setting_key`, `previous_value_json`, `new_value_json`

### 5. `notifications` — inny model
- DB ma `type` jako `text` (nie enum), brak `read_at`

### 6. `branding_settings` — model się rozjechał
- DB ma ~50 kolumn z hardkodowanymi tokenami (light/dark dla każdego elementu UI), `default_theme`, `border_radius`, `box_shadow`
- DB_SCHEMA opisuje minimalny schema z `active_theme_id`, `dark_mode_enabled` — których w DB nie ma

### 7. `branding_themes`
- DB ma: `is_default` (nie `is_active`/`is_system`), dodatkowo `border_radius`, `box_shadow`
- DB_SCHEMA wymienia `is_active`, `is_system` — brak w DB

### 8. `auth_providers` — zupełnie inny PK
- DB ma: `id uuid pk`, `provider_name`, `provider_type`, `display_order`, `config`
- DB_SCHEMA mówi: `provider_code text pk`, `config_json`

### 9. `webhooks` — częściowa zgodność
- DB ma poprawnie: `secret_ref`, `timeout_seconds`, `retry_count` (po Phase 2)
- ALE DB ma `url` (nie `target_url`), `events` (nie `subscribed_events_json`)

### 10. `webhook_logs` — luźniejszy model
- DB ma: `event` (nie `event_code`), `payload`, `response_body`, brak `request_headers_json`, `duration_ms`, FK do webhook_events

### 11. `smtp_settings` — brak password_secret_ref
- DB ma `is_active`, hasło trzymane w `vault.secrets` pod nazwą `smtp_password` (nie w kolumnie `password_secret_ref`)
- Brak `reply_to_email`

### 12. `email_templates`
- DB ma `code` jako kolumna (nie unique constraint w dokumencie), dodatkowo `plain_text_body`

### 13. `registration_settings` — inne nazwy
- DB ma: `require_email_verification`, `allow_self_signup`, `allow_email_invitation`, `allow_admin_creation`
- DB_SCHEMA mówi: `self_signup_enabled`, `email_verification_required`, `invite_only_mode`, `approved_domains_json`

### 14. Brak w DB (dokument je opisuje)
- Tabel: `webhook_events`, `system_modules`, `migration_jobs`, `connection_profiles_meta`, `app_releases`, `backup_catalog`, `restore_jobs`, `feature_flags`, `workspaces`, `workspace_memberships`
- Sprawdzę faktyczną obecność przez `supabase--read_query` w kroku implementacji (mogą istnieć — `<supabase-tables>` pokazuje tylko tabele z RLS).

### 15. `app_setup_config` — istnieje w DB, brak w DB_SCHEMA
- Należy dodać sekcję dokumentującą tę tabelę używaną przez setup wizard.

### 16. Funkcje DB nieudokumentowane
- `has_permission`, `has_role`, `is_admin`, `check_user_active`, `update_smtp_settings`, `get_smtp_password_for_runtime`, `get_webhook_secret`, `normalize_webhook_secret_ref`, `audit_webhook_change`, `log_settings_change`, `handle_new_user`, `get_public_tables`
- Brakuje wymienianej w planie C-03 funkcji `log_audit_event` — trzeba zweryfikować czy istnieje

## Plan poprawek (do wykonania w default mode)

### Krok 1: weryfikacja stanu bazy (read-only zapytania)
1. Sprawdzić obecność tabel "z migracji P0/Phase 2" które nie są w `<supabase-tables>`: `webhook_events`, `migration_jobs`, `connection_profiles_meta`, `backup_catalog`, `restore_jobs`, `system_modules`, `app_releases`, `setting_history`, `feature_flags`, `workspaces`, `workspace_memberships`, `maintenance_settings`.
2. Zweryfikować obecność funkcji `log_audit_event` i policy `"Authenticated users can insert audit logs"` — według planu C-03 miała zostać usunięta, ale `<rls-policies>` ją wciąż pokazuje.

### Krok 2: przepisanie `DB_SCHEMA.md`
Dla każdej sekcji wybrać jedno z dwóch podejść:
- **(A) "stan faktyczny"** — przepisać definicję pól zgodnie z DB i dodać sekcję "⚠️ Rozbieżność z planem docelowym" wskazującą różnice (preferowane).
- **(B) "stan docelowy"** — zachować obecny opis i dodać tabelę "Status implementacji" pokazującą co jest zrobione, co pending.

Rekomendacja: **podejście A** dla MVP — DB_SCHEMA powinna odzwierciedlać rzeczywistość, plan docelowy idzie do osobnego pliku (np. `DB_SCHEMA_ROADMAP.md` lub sekcji "Backlog zmian schematu" na końcu).

Konkretne zmiany w DB_SCHEMA.md:
- `profiles`: zaktualizować listę pól, oznaczyć `account_status` jako `text` z notką "docelowo enum"
- `audit_logs`: poprawić nazwy kolumn (`user_id`, `details`), dodać notkę o brakujących polach (`severity`, `target_user_id`, `user_agent`)
- `app_settings`, `setting_history`: przepisać do faktycznych kolumn
- `notifications`: poprawić, dodać notkę "type docelowo enum"
- `branding_settings`: zastąpić listę faktyczną (z notką że to "płaski model tokenów" zamiast docelowego z `active_theme_id`)
- `branding_themes`: dodać `border_radius`, `box_shadow`, `is_default`
- `auth_providers`: przepisać do `id/provider_name/provider_type/config/display_order`
- `webhooks`: poprawić `url`/`events`
- `webhook_logs`: poprawić `event`/`payload`/`response_body`
- `smtp_settings`: usunąć `password_secret_ref`, dodać notkę "hasło w vault.secrets pod nazwą smtp_password"
- `email_templates`: dodać `plain_text_body`
- `registration_settings`: przepisać do faktycznych nazw (`require_email_verification` itd.)
- Dodać sekcję `app_setup_config`
- Dodać sekcję "Funkcje pomocnicze DB" z listą wszystkich SECURITY DEFINER funkcji
- Dodać sekcję "Triggery aktywne" (`update_updated_at_column`, `log_settings_change`, `audit_webhook_change`, `normalize_webhook_secret_ref`, `handle_new_user`)
- Dodać sekcję "Vault secrets" wymieniającą `smtp_password` i wzorzec `webhook_secret_<id>_<random>`

### Krok 3: aktualizacja `CHANGELOG.md`
- W sekcji `[0.1.2-alpha]` dodać wpis o migracjach Phase 2 (C-05/C-07/C-08/C-11/C-14) z 2026-04-19: rename `color_data → tokens_json`, `secret → secret_ref` z migracją do Vault, dodanie `timeout_seconds`/`retry_count`, RPC `get_smtp_password_for_runtime`, status `ready_for_cutover` w `migration_jobs`, indeksy wydajnościowe.
- Skorygować linię 33 ("nazwy kolumn ujednolicone z DB_SCHEMA.md: setting_history, secret_ref, tokens_json") — flagging że jest to częściowo zrobione (tylko branding/webhooks).

### Krok 4: drobne poprawki w innych .md
- `API.md`: sprawdzić czy referencje do kolumn (`secret_ref` itp.) są spójne — jeśli używa starych nazw, poprawić.
- `SECURITY.md`: dodać notkę o `audit_logs` policy do weryfikacji (obecnie wg `<rls-policies>` policy wstawiania nadal istnieje, niezgodnie z planem C-03).

### Krok 5: pamięć projektu
- Zaktualizować `mem://features/database-administration` jeśli zawiera odniesienia do nazw kolumn, które się zmieniły.

## Zakres zmian plikowych

| Plik | Akcja |
|------|-------|
| `DB_SCHEMA.md` | Duża aktualizacja — przepisanie ~12 sekcji do stanu faktycznego, dodanie 3 nowych sekcji (app_setup_config, funkcje, triggery) |
| `CHANGELOG.md` | Dodanie wpisu o Phase 2 w sekcji 0.1.2-alpha |
| `API.md` | Drobna weryfikacja spójności nazw kolumn |
| `SECURITY.md` | Notka o weryfikacji audit_logs INSERT policy |

## Co poza zakresem

- **Brak zmian w kodzie aplikacji** — to czysta aktualizacja dokumentacji.
- **Brak migracji DB** — nie poprawiamy schematu bazy, tylko opisujemy jego faktyczny stan.
- Decyzje o tym czy "zrównać" DB z DB_SCHEMA (rename kolumn, dodanie enumów, brakujących pól) zostają jako backlog dla Codex w osobnym epicu.

