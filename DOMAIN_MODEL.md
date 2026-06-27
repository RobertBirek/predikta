# DOMAIN_MODEL.md

## Cel

Model domenowy, model danych i reguły biznesowe dla **Predikty** jako platformy modułów domenowych.

## Warstwy modelu

- **platform core** — auth, RBAC, audit, settings, AI providers, deploy, backup/restore,
- **domain framework** — wspólne pojęcia, encje i kontrakty dla modułów domenowych,
- **domain instances** — konkretne realizacje `domains/<domain-key>` osadzone na foundation.

## Założenia modelowania

- MVP działa globalnie (single-tenant), ale każda encja może otrzymać w przyszłości `workspace_id`.
- Operacje uprzywilejowane są wykonywane przez backend (RPC/Edge Function), nie bezpośrednio z klienta.
- RLS domyślnie aktywne.
- Soft-delete dla użytkowników (`profiles.deleted_at`).
- Każda krytyczna zmiana tworzy wpis auditowy.
- Nazwy encji, tras i kluczy w warstwie domenowej są neutralne — bez nazw operatorów ani marek.
- Nazwy własne gier (Lotto, Eurojackpot itp.) są dozwolone w nazwach wyświetlanych UI (np. nazwa gry w `draw_games.name`) na podstawie art. 156 p.w.p. — użytkownicy muszą rozpoznać, czego dotyczą dane.
- Logo i kolorystyka operatorów są zakazane.

## Pojęcia wspólne domain framework

| Pojęcie              | Opis                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `domain`             | Klucz identyfikujący moduł domenowy (`draws`).                    |
| `external_source`    | Zewnętrzne źródło danych (API operatora, CSV, manual).            |
| `dataset`            | Znormalizowany zbiór danych w modelu Predikty.                    |
| `import_job`         | Import danych z pliku użytkownika z walidacją i raportem.         |
| `sync_job`           | Synchronizacja z zewnętrznym źródłem, z deduplikacją i retry.     |
| `analysis_snapshot`  | Przypisany snapshot statystyczny (zakres dat, typ).               |
| `generator_request`  | Żądanie wygenerowania zestawu (tryb, filtry, kontekst).           |
| `generated_set`      | Wygenerowany zestaw wartości z metadanymi (tryb, AI, disclaimer). |
| `user_journal_entry` | Prywatny wpis użytkownika (zestaw, data, koszt, wynik).           |
| `outcome_record`     | Oficjalny rekord wyniku (wartości, stopnie, źródło).              |
| `ai_explanation`     | Opis analityczny wygenerowany przez AI z disclaimerem.            |

## Domain instance: draws

Pierwszy moduł domenowy Predikty. Neutralny moduł analizy historycznych losowań i zestawów liczbowych.

Zakres:

- definicje abstrakcyjnych typów gier i harmonogramów,
- historia wyników i stopni jako dane referencyjne,
- statystyki i snapshoty obliczeniowe,
- generator zestawów z disclaimerem (tryby: losowy, statystyczny, AI),
- prywatny dziennik użytkownika (zestawy, koszty, wyniki),
- import CSV wyników i danych użytkownika,
- synchronizacja z zewnętrznymi źródłami danych przez trusted backend paths,
- AI explanations w modelu edukacyjnym z obowiązkowym disclaimerem.

Zasady domeny:

- brak nazw operatorów w strukturze produktu,
- brak odpowiedzi sugerujących gwarancję wyniku,
- generator i AI zawsze z widocznym disclaimerem,
- sync i import przez backend, nigdy bezpośrednio z klienta,
- dane użytkownika (dziennik) są owner-scoped i eksportowalne.

## Enumy rekomendowane

- `app_role`: `super_admin | admin | user`
- `account_status`: `active | inactive | suspended | invited | deleted`
- `notification_type`: `info | success | warning | error`
- `audit_severity`: `info | warning | critical`
- `setting_domain`: `app | branding | auth | registration | smtp | email_template | webhook | module`
- `module_status` (opcjonalnie): `enabled | disabled | hidden`

## Effective permissions

- Użytkownik może mieć **wiele ról jednocześnie**.
- Effective permissions = suma permissionów ze wszystkich ról (`user_roles -> role_permissions -> permissions`) + ewentualne granty specjalne (na przyszłość).
- Deny-rules (jeśli dodane później) muszą mieć priorytet nad allow.

## Klasyfikacja pól

- **publiczne**: możliwe do odczytu przez klienta bez ryzyka (np. `branding_settings.company_name`).
- **prywatne**: widoczne dla zalogowanego użytkownika/admina wg RLS.
- **wrażliwe**: sekrety / dane operacyjne (SMTP hasło, webhook secret) — nigdy nie wracają jawnie do klienta.
- **backend-only**: pola techniczne i auditowe używane przez backend (np. `assigned_by`, `updated_by`, `details_json`).

---

## Encje (MVP)

### 1) profiles

**Cel:** profil użytkownika i status konta.

**Pola:**

- `id uuid PK` (required, = `auth.users.id`, backend-only)
- `first_name text` (optional, prywatne)
- `last_name text` (optional, prywatne)
- `avatar_url text` (optional, publiczne/prywatne zależnie od bucketu)
- `phone text` (optional, prywatne)
- `company_name text` (optional, prywatne)
- `tax_id text` (optional, wrażliwe)
- `address_line_1 text` (optional, prywatne)
- `address_line_2 text` (optional, prywatne)
- `city text` (optional, prywatne)
- `postal_code text` (optional, prywatne)
- `country text` (optional, prywatne)
- `onboarding_completed boolean default false` (required)
- `preferred_theme text default 'system'` (required)
- `locale text default 'pl'` (required)
- `account_status account_status default 'active'` (required)
- `last_login_at timestamptz` (optional, backend-only)
- `created_at timestamptz` (required)
- `updated_at timestamptz` (required)
- `deleted_at timestamptz` (optional)

**Indeksy:** `account_status`, `last_login_at`, partial index `deleted_at is null`.

**Self-service:** edycja `first_name`, `last_name`, `avatar_url`, `phone`, `preferred_theme`, `locale`, części adresowe.

**Admin-only:** `account_status`, `deleted_at`, dane compliance (`tax_id`) i operacje globalne.

**Lifecycle/status:**

- `invited -> active` (po aktywacji)
- `active <-> inactive`
- `active|inactive -> suspended`
- `* -> deleted` (soft delete)

**Skutki zmiany statusu:**

- `suspended/deleted`: blokada logowania i odświeżenia sesji.
- `inactive`: logowanie możliwe zależnie od polityki (rekomendacja: blokada wejścia do aplikacji).

**Przykład:**

```json
{ "id": "uuid", "first_name": "Jan", "account_status": "active", "onboarding_completed": true }
```

### 2) roles (model systemowy)

**Cel:** role startowe i przyszłe role elastyczne.

MVP: enum `app_role` + tabela `user_roles`.
Przyszłość: osobna tabela `roles` (`id`, `code`, `is_system`, `scope`).

### 2a) user_roles

**Cel:** przypisanie roli do użytkownika.

**Pola:** `id`, `user_id`, `role app_role`, `assigned_by`, `assigned_at`, `created_at`.

**Unikalność:** `(user_id, role)`.

### 3) permissions

**Cel:** granularne uprawnienia.

**Pola:** `id`, `code unique`, `name`, `description`, `category`, `is_system`, `created_at`.

**Walidacje:**

- `code` w formacie `domain.action` (np. `users.read`, `settings.smtp.manage`).
- systemowe permissiony (`is_system=true`) niemodyfikowalne dla admin bez `super_admin`.

### 4) role_permissions

**Cel:** mapowanie rola -> permission.

**Pola:** `id`, `role app_role`, `permission_id`, `created_at`.

**Unikalność:** `(role, permission_id)`.

### 5) groups

**Cel:** grupowanie organizacyjne; przyszłościowo scope dostępu.

**Pola:** `id`, `name`, `slug unique`, `description`, `is_active`, `created_by`, `created_at`, `updated_at`.

**Usuwanie grupy:** soft-deactivate (`is_active=false`) + automatyczne rozpięcie `user_groups` lub blokada usunięcia przy przypisaniach (MVP: deactivate zamiast hard delete).

### 6) user_groups

**Cel:** mapowanie user -> group.

**Pola:** `id`, `user_id`, `group_id`, `assigned_by`, `assigned_at`, `created_at`.

**Unikalność:** `(user_id, group_id)`.

### 7) audit_logs

**Cel:** niezmienialny ślad operacji krytycznych.

**Pola:** `id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `target_user_id`, `details_json`, `ip_address`, `user_agent`, `severity`, `created_at`.

**Obowiązkowo logować:** zmiany ról, permissionów, statusów, providerów, SMTP, webhooków, maintenance, branding theme activation, bulk actions.

**Standard action:** `resource.verb` (np. `user.status_changed`).

**Minimalne `details_json`:** `{"before":{},"after":{},"reason":null,"request_id":"..."}`.

**Ochrona:** append-only (brak update/delete dla UI), tylko backend insert.

### 8) notifications

**Cel:** in-app komunikaty użytkownika.

**Pola:** `id`, `user_id`, `title`, `message`, `type`, `link`, `is_read`, `read_at`, `created_at`.

**Self-service:** `mark as read`, `mark all as read`, tylko własne rekordy.

**Retention:** np. 180 dni (zadanie cykliczne).

### 9) app_settings

**Cel:** globalny KV store dla niespecjalizowanych flag.

**Pola:** `key PK`, `value_json`, `value_type`, `is_public`, `is_sensitive`, `updated_by`, `updated_at`.

**Ograniczenie:** nie używać dla domen specjalistycznych (auth/smtp/branding/webhooks mają własne tabele).

### 10) branding_settings

**Cel:** aktywna konfiguracja brandingu.

**Pola:** logo/favicons, kolory semantyczne, `custom_css`, `dark_mode_enabled`, `active_theme_id`, `updated_by`, `updated_at`.

**Zasada:** to aktualny runtime state, nie biblioteka szablonów.

### 11) branding_themes

**Cel:** zapisane tematy/szablony.

**Pola:** `id`, `name`, `description`, `tokens_json`, `is_active`, `is_system`, `created_by`, `created_at`, `updated_at`.

**Walidacja `tokens_json`:** wymagane tokeny (np. `color.primary`, `color.secondary`, `color.surface`, `radius.md`, `font.sans`), zakaz arbitralnych wartości poza schematem.

**Aktywacja:** transakcja: ustaw `branding_settings.active_theme_id` + synchronizacja CSS variables + audit log.

### 12) auth_providers

**Cel:** konfiguracja metod logowania.

**Pola:** `provider_code PK`, `is_enabled`, `config_json`, `updated_by`, `updated_at`.

**MVP:** `email_password`, `google_oauth`, `mfa_totp`.

**UI vs backend:**

- UI: flagi i bezpieczne pola konfiguracyjne.
- backend-only: client secrets, redirect secret config, polityki wymuszające.

**Reguła bezpieczeństwa:** nie wolno wyłączyć wszystkich providerów logowania.

### 13) registration_settings

**Cel:** polityka rejestracji.

**Pola:** `self_signup_enabled`, `email_verification_required`, `default_role`, `invite_only_mode`, `approved_domains_json`, `updated_by`, `updated_at`.

**Walidacje:** `default_role != super_admin` (rekomendacja), poprawne domeny.

### 14) smtp_settings

**Cel:** konfiguracja wysyłki email.

**Pola:** `host`, `port`, `username`, `password_secret_ref|encrypted_value`, `sender_name`, `sender_email`, `reply_to_email`, `is_enabled`, `updated_by`, `updated_at`.

**Wrażliwe:** hasło nigdy nieczytelne po zapisie; odczyt maskowany.

**Test połączenia:** osobny endpoint backendowy (`test_connection`) bez zwrotu sekretów.

### 15) email_templates

**Cel:** szablony email systemowych.

**Pola:** `code unique`, `slug unique`, `name`, `subject`, `html_body`, `is_active`, `updated_by`, `updated_at`.

**System codes MVP:** `welcome_email`, `password_reset`, `account_invite`, `account_suspended`, `maintenance_notice`.

**Wersjonowanie:** rekomendowane przez tabelę historyczną `email_template_versions` (po MVP).

**Walidacje:** placeholdery `{{token}}` tylko z białej listy.

### 16) webhooks

**Cel:** konfiguracja subskrypcji zdarzeń outbound.

**Pola:** `id`, `name`, `target_url`, `secret_ref`, `subscribed_events_json`, `is_active`, `timeout_seconds`, `retry_count`, `created_by`, `created_at`, `updated_at`.

**Walidacje:** HTTPS only, timeout 1-30s, retry 0-10.

### 17) webhook_logs

**Cel:** log prób dostarczenia webhooków.

**Pola:** `id`, `webhook_id`, `event_code`, `request_headers_json`, `request_body_json`, `response_status`, `response_body_excerpt`, `attempt_number`, `duration_ms`, `is_success`, `created_at`.

**Ochrona:** brak sekretu i pełnych wrażliwych payloadów.

### 18) webhook_events

**Cel:** katalog eventów i ich schematów.

**Pola:** `code PK`, `name`, `description`, `payload_schema_json`, `is_active`.

**MVP eventy:** `user.login`, `user.logout`, `profile.updated`, `user.created`, `user.invited`, `user.status_changed`, `user.role_changed`, `user.groups_changed`, `permission.granted`, `permission.removed`, `system_module.updated`, `webhook.test_dispatched`, `branding_theme.imported`.

### 19) system_modules

**Cel:** sterowanie modułami panelu.

**Pola:** `code PK`, `name`, `description`, `route`, `icon`, `is_enabled`, `assigned_by`, `assigned_at`, `required_permission`, `sort_order`, `created_at`, `updated_at`.

### 20) setting_history

**Cel:** historia zmian ustawień.

**Pola:** `id`, `setting_domain`, `setting_key`, `previous_value_json`, `new_value_json`, `changed_by`, `changed_at`.

**Zasada:** redakcja sekretów w `*_value_json`.

---

## RLS (minimalny zestaw)

- `profiles`: user select/update tylko `id = auth.uid()`, admin/super_admin przez permission.
- `notifications`: tylko `user_id = auth.uid()`.
- `audit_logs`: read tylko z `audit.read`; insert tylko backend.
- `user_roles`, `role_permissions`, `permissions`: read dla admin z permission; write tylko backend/super_admin.
- `smtp_settings`, `webhooks`, `auth_providers`, `registration_settings`, `app_settings` (wrażliwe): read/write przez backend + permission.
- `branding_settings` publiczna część do odczytu, write admin wg permission.

## Kluczowe relacje

- `profiles 1:N user_roles`
- `permissions N:M app_role` przez `role_permissions`
- `profiles N:M groups` przez `user_groups`
- `profiles 1:N notifications`
- `profiles 1:N audit_logs(actor)`
- `branding_settings N:1 branding_themes`
- `webhooks 1:N webhook_logs`

## Edge cases i wymagane zachowania

- Admin odbiera sobie `admin.users.manage` -> UI ostrzega, backend może wymagać potwierdzenia drugiego kroku.
- Wyłączenie wszystkich providerów auth -> blokowane walidacją transakcyjną.
- `suspended` user loguje się -> twarda odmowa.
- Maintenance mode przy aktywnej sesji -> non-admin natychmiastowy redirect do maintenance.
- Webhook 500 -> retry z backoff + wpis w `webhook_logs`.
- Usunięty aktywny theme -> fallback do systemowego default i audit.
- Deleted user w audit logach -> referencja pozostaje, dane nieusuwane.
- Google wyłączony, user miał tylko Google -> komunikat i flow odzyskania (admin reset/invite).
- Bulk action mixed statuses -> operacja częściowa + raport per rekord.

## Minimalny model startowy MVP

- Wszystkie encje z listy 1-20.
- Role systemowe i permission matrix.
- Audyt krytycznych operacji + setting history.
- Webhooks z HMAC, retry, timeout.
- Branding runtime + themes templates.

## Rekomendowane rozszerzenia (po MVP)

- `workspace_id` i tenant-scoped RLS.
- custom roles (tabela `roles`).
- policy engine (allow/deny, condition-based permissions).
- email template versioning.
- PII encryption at rest (wybrane pola `profiles`).
- feature flags per workspace/module.

## Decyzje, których nie wolno zostawić niejawnych

1. Czy `inactive` blokuje logowanie czy tylko operacje po loginie.
2. Które permissiony są krytyczne i immutable dla admin.
3. Fallback theme przy usunięciu aktywnego motywu.
4. Minimalny zestaw aktywnych providerów auth wymagany przez system.
5. Polityka retention dla audit_logs, webhook_logs, notifications.
6. Zakres maskowania sekretów i redakcji historycznych wartości.
7. Czy grupy wpływają na access control już w MVP czy tylko organizacyjnie.
8. Jakie bulk actions są atomowe, a jakie częściowe.
9. Dokładne reguły maintenance mode dla aktywnych sesji i API.
10. Strategia migracji do multi-tenant (`workspace_id`, klucze złożone, RLS).
