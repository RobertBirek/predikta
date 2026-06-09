# CHANGELOG.md

## [0.1.3-alpha] - Unreleased

### Security (audit + deploy hardening — 2026-06-09)
- Zawężono `public.log_audit_event(...)` dla `authenticated` do akcji self-service: `user.login`, `user.logout`, `profile.updated`.
- Dodano walidację encji aktora w `log_audit_event` (`entity_id` musi odpowiadać `auth.uid()` dla `user.login/logout`), walidację `details` jako obiektu JSON oraz ignorowanie `_ip_address` z klienta.
- Dodano `public.log_audit_event_as(...)` (`service_role`) dla trusted backend/Edge audit paths.
- Przeniesiono krytyczne audyty admin z UI do backend/DB:
  - `admin-users` zapisuje `user.created` i `user.invited` po stronie Edge Function,
  - trigger `audit_system_module_change` zapisuje `system_module.updated`,
  - trigger `audit_widgetlab_theme_import` zapisuje `branding_theme.imported`.
- Usunięto duplikaty triggerów po nakładających się migracjach (`20260609231000_cleanup_duplicate_triggers.sql`) — eliminuje podwójne wpisy audytu.
- Dodano runbook smoke dla hardeningu audytu: `docs/ops/ADMINCORE_AUDIT_HARDENING_STAGING_SMOKE.md`.

### Deploy / Ops (2026-06-09)
- Dodano `POSTGRES_PASSWORD_URI` (URL-encoded) do template env i generatora sekretów (`deploy/.env.example`, `deploy/.env.template`, `deploy/scripts/generate-secrets.sh`).
- `deploy/compose.yaml` używa `POSTGRES_PASSWORD_URI` w DSN usług (`auth`, `rest`, `storage`, `analytics`, backup DSN), co eliminuje problemy z hasłami zawierającymi znaki specjalne.
- Dodano linkowanie i aktualizacje dokumentacji deploy/security pod nowy kontrakt audytu i obsługę DSN.

### Security (audit hardening — 2026-05-31)
- **#1 Hierarchia ról**: aktor niebędący `super_admin` nie może mutować konta `super_admin` (reset hasła, zmiana roli, statusu, grup). Nowy guard `isPrivilegedTargetMutationBlocked` + `ensureActorMayMutateTarget` w edge function `admin-users`. Eliminuje wektor przejęcia konta przez `reset_user_password`.
- **#2 Inwariant metod logowania w DB**: trigger `trg_prevent_last_auth_provider_disabled` (BEFORE UPDATE/DELETE na `auth_providers`) blokuje wyłączenie/usunięcie ostatniego aktywnego providera na poziomie bazy — nieobchodzalne nawet przez bezpośredni PostgREST. Analogiczny do `trg_prevent_last_super_admin_loss`.
- **#3 Audyt zmian ról i grup**: edge function `admin-users` emituje `user.role_changed` (z `previous_roles`), `user.groups_changed`, `user.bulk_role_changed`, `user.bulk_groups_changed`, `user.password_reset` — nazwy zgodne z `AuditAction` w `auditLog.ts`.
- **#4 Paginacja `listUsers`**: `admin.listUsers()` domyślnie zwracał maks. 50 użytkowników. Nowy `fetchAllAuthUsers()` paginuje (perPage 1000) — lista użytkowników i kontrola duplikatów e-mail działają poprawnie dla dowolnej liczby kont.
- **#5 Granularne uprawnienia w `admin-users`**: `create_user`/`invite_user` → `users.create`, `update_user_role` (+ bulk) → `users.roles`, `reset_user_password` → `users.edit`, `assign_groups` (+ bulk) → `groups.manage`. Poprzednio tylko zmiana statusu korzystała z `ensurePermission`.
- **#6 Guard SSRF webhooków**: `evaluateWebhookUrlSafety()` egzekwowany w `dispatchToWebhook` — odrzuca schematy inne niż `http(s)`, adresy loopback/prywatne/link-local IPv4+IPv6 (w tym `169.254.169.254`), hosty bez FQDN i `*.internal`/`*.local`. Nieobchodzalne nawet przy bezpośrednim insercie do tabeli.
- Nowe testy: T-12b (hierarchia ról), T-SSRF-01..05 (SSRF guard); 159/159 testów.
- Wdrożone na produkcji: migracja `20260531120000` + redeploy edge functions `admin-users`/`dispatch-webhook`.

### Chore (cleanup — 2026-05-31)
- Usunięto martwe artefakty Lovable: `src/integrations/lovable/`, `LOVABLE_PROJECT_KNOWLEDGE.md`, `.lovable/plan.md`, deps `@lovable.dev/cloud-auth-js` i `lovable-tagger`, plugin `componentTagger` z `vite.config.ts`.
- Usunięto `frontend/nginx/default.conf` — unreferencjonowana pozostałość po wycofanym split-stacku.
- Usunięto `bun.lock`/`bun.lockb` — kanoniczną ścieżką instalacji jest `npm ci` (`package-lock.json`).
- Dodano `@testing-library/dom` jako jawny devDependency.
- Zaktualizowano pliki wiedzy: `SECURITY.md`, `DB_SCHEMA.md`, `AGENTS.md`, `README.md`, `CHANGELOG.md`.

## [0.1.2-alpha] - Unreleased

### Added (Unified Docker stack template — 2026-05-22)
- Dodano repo-owned artefakty deployowe: `deploy/compose.yaml`, `deploy/.env.example`, `deploy/.env.template`, `deploy/nginx/default.conf`, `deploy/scripts/*`
- Dodano `Dockerfile.web`, `Dockerfile.api`, `Dockerfile.functions` jako wersjonowane obrazy core
- Dodano dokumenty operacyjne: `docs/ops/ADMINCORE_DOCKER_AUDIT.md`, `ADMINCORE_STACK_DESIGN.md`, `ADMINCORE_RELEASE_PROCESS.md`, `ADMINCORE_NEW_APP_TEMPLATE.md`
- Dodano minimalny repo-owned template self-hosted Supabase pod jeden stack Compose
- Ujednolicono dokumentację pod `API_PORT=8787` zamiast starego, niespójnego `PORT=3001`
- Dodano `.dockerignore` oraz reguły `.gitignore` dla nowych plików deployowych

### Added (AI Providers Foundation — 2026-05-19)
- **Admin Settings → AI Providers** (`/admin/settings/ai-providers`): nowy moduł konfiguracji providerów modeli AI
- **DB migrations** (20260519130000–20260519134000): 7 tabel (ai_providers, ai_provider_models, ai_model_pricing, ai_provider_budgets, ai_provider_usage_snapshots, ai_provider_sync_jobs, fx_rates), RLS, 7 permisji `ai.*`, widok `ai_providers_safe`, vault helper functions (SECURITY DEFINER)
- **Edge Function `ai-providers`**: 10 akcji — CRUD providerów, test połączenia, sync modeli, sync pricing, sync kursów walut (NBP)
- **Provider adapters**: openai_native, openai_compatible, anthropic_native, google_native, local_runtime, custom
- **NBP FX rates sync**: kursy walut do PLN z `api.nbp.pl`, tabela `fx_rates`, graceful fallback przy niedostępności API
- **Bezpieczeństwo**: API keys przechowywane wyłącznie w Supabase Vault; widok `ai_providers_safe` nigdy nie eksponuje `secret_ref`; audit log redaguje sekrety
- **Frontend**: `aiProvidersApi.ts` (typy, zod schemas, API client), `AiProvidersSettingsPage.tsx` (minimalna strona), routing
- **Testy**: 10 testów (T-AI-01 do T-AI-10) — walidacja zod, maskowanie sekretów, kontrakt SQL vault, przeliczenie PLN
- Rozszerzono `AuditAction` (11 nowych eventów `ai_provider.*`, `fx_rates.synced`) i `AppPermission` (7 typów `ai.*`)

### Added (Documentation self-hosted canon — 2026-05-19)
- Stworzono `LOVABLE_PROJECT_KNOWLEDGE.md` — gotowy kanon zasad dla Lovable: self-hosted Supabase jako źródło prawdy, rola Lovable, źródła prawdy, zasady UI, bezpieczeństwo
- Zaktualizowano `AGENTS.md`: nowa sekcja "Self-hosted Supabase — źródło prawdy" z zakazem Lovable Supabase Cloud i zakresem odpowiedzialności Claude Code
- Zaktualizowano `PRD.md`: status infrastruktury (self-hosted Supabase done, Lovable Supabase Cloud nie używany)
- Zaktualizowano `README.md`: tabela zmiennych ENV z podziałem frontend/backend i ostrzeżeniem o `service_role_key`
- Zaktualizowano `API.md`: sekcja zasad dostępu (admincore-api backend-only, brak sekretów w UI, zakaz alternatywnych endpointów przez Lovable)
- Zaktualizowano `SECURITY.md`: sekcja sekretów i zmiennych środowiskowych (service_role_key backend-only, runtime config, zakazy Lovable Project Knowledge)
- Zaktualizowano `DB_SCHEMA.md`: zasada DB_SCHEMA.md vs DOMAIN_MODEL.md (stan obecny vs backlog)
- Zaktualizowano `PLAN.md` i `TASKS.md`: status infrastruktury self-hosted i nowy Epic 18

### Added (WidgetLab integration Etap 2 — 2026-04-25)
- **Pełen model importu z WidgetLab** — rozszerzenie tabeli `branding_themes` o `typography_json`, `spacing_json`, `overrides_json`, `source`, `source_meta` (migracja z defaultami `'{}'::jsonb` — wsteczna kompatybilność)
- Obsługa `theme_type: "paired"` z `tokens.dark.colors` → automatyczny import obu palet (badge "paired auto" w UI, target ignorowany)
- Mapowanie typografii akceptuje format zagnieżdżony (`fontFamily.sans`) i płaski (`fontFamily: "Inter"` + `fontFamilyMono`)
- Whitelist nadpisań komponentów: `button|card|input|dialog|tooltip|badge|select|popover|dropdown` × `borderRadius|boxShadow|padding|fontSize` (wszystko spoza → `ignored_fields` z opisem)
- `tokens.borders.color` jako fallback dla `border_color`, `tokens.borders.width` → `overrides_json.global.borderWidth`
- Klucze bez odpowiednika w CAP (`card`, `popover`, `ring`, `*-foreground`, `input`) → `ignored_fields` z czytelnym opisem dlaczego
- Custom CSS świadomie pomijany (zawsze w `ignored_fields`)
- UI: ukrycie RadioGroup gdy `paired` z dwiema paletami (alert info), tabs Light/Dark dla podglądu kolorów paired, sekcje Typografia/Spacing/Nadpisania komponentów
- Audit `branding_theme.imported` rozszerzony o flagi `has_typography`, `has_spacing`, `has_overrides`, `is_paired_auto`, `target_mode`
- 29 testów (z 14 → 29) w `src/test/branding/widgetlabImport.test.ts` — typografia (oba formaty), spacing, whitelist, paired, source_meta, borders fallback, API integration

### Added (WidgetLab integration MVP — 2026-04-25)
- **Integracja WidgetLab Themes (import-only)**: nowa zakładka `/admin/settings/widgetlab` umożliwia import motywów z aplikacji WidgetLab (schema_version 1.0)
- `src/lib/widgetlabThemeMapper.ts`: zod-walidowany parser + funkcja `mapWidgetLabToBrandingTheme(theme, target)` mapująca semantyczne tokeny WidgetLab (primary, secondary, background, foreground, muted, accent, border, destructive, chart-1..5) na pola `branding_themes.tokens_json` (light/dark)
- `src/lib/widgetlabThemeApi.ts`: `importWidgetLabTheme(theme, target)` — INSERT do `branding_themes` z auto-suffix przy kolizji nazwy + audit event `branding_theme.imported`
- UI z trzema trybami mapowania (light / dark / oba), preview kolorów, listą pominiętych pól (typography, spacing, componentOverrides, custom_css — etap 2) i ConfirmDialog
- Limit pliku 100 KB (anty-DoS), walidacja regex hex, wymagane `primary` i `background` w `tokens.colors`
- 14 testów jednostkowych w `src/test/branding/widgetlabImport.test.ts` (walidacja zod, mapping light/dark/both, lista ignored_fields, defaultTargetMode)
- Bez zmian w DB, bez zmian w `BrandingThemeManager` ani `BrandingSettingsPage` (chronione UI wg AGENTS.md)

### Added (Phase 4 DX/Tooling — 2026-04-19)
- **TypeScript strict mode**: `strict: true` w `tsconfig.json` i `tsconfig.app.json` — 0 błędów po włączeniu (codebase był już zgodny)
- **Code splitting**: `manualChunks` w `vite.config.ts` — bundle rozbity z 1 chunka 1.46 MB na 6 chunków: `vendor-react` (178 kB), `vendor-ui` (176 kB), `vendor-charts` (408 kB), `vendor-query` (32 kB), app code (692 kB); vendor chunks cache'owane niezależnie od deployów

### Known gaps po Phase 4
- `@vitejs/plugin-react-swc` v3 nie wspiera Vite 8 — warning o deprecated `esbuild` opcji pozostaje; migracja na `@vitejs/plugin-react-oxc` wstrzymana (brak stabilnego release dla Vite 8)
- Browserslist update niemożliwy w tym środowisku (`bun` wymagany przez `update-browserslist-db`)

### Added (Phase 3 hardening — 2026-04-19)
- **C-03 zamknięte**: dodana funkcja `public.log_audit_event(_action, _entity_type, _entity_id, _details, _ip_address)` (`SECURITY DEFINER`) jako jedyna ścieżka zapisu do `audit_logs` z UI
- **C-03 zamknięte**: cofnięta polityka `INSERT` dla roli `authenticated` na `public.audit_logs` — zapis tylko przez `log_audit_event()` lub triggery `SECURITY DEFINER`
- helper `src/lib/auditLog.ts` + `src/features/shared/helpers/audit.ts` (`auditSafe`) zaktualizowane do wywoływania RPC `log_audit_event`
- utworzona tabela `public.setting_history` (RLS: tylko admin SELECT, brak INSERT/UPDATE/DELETE z UI) jako jednolita historia zmian ustawień
- utworzona tabela `public.webhook_events` (katalog event codes) — zastępuje hardkodowaną listę w UI
- trigger `log_settings_change` na `public.app_settings` aktywny — zapisuje zmiany do `audit_logs` (`settings.updated`) i `setting_history` (`setting_domain='app_settings'`)
- generyczny trigger `audit_table_change` aktywny na `smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings` — zapisuje audyt + `setting_history` (`setting_domain = TG_TABLE_NAME`, `setting_key = id::text`) z redakcją wrażliwych pól (`auth_providers.config`, `smtp_settings.password`)
- trigger `audit_webhook_change` + `normalize_webhook_secret_ref` aktywny na `public.webhooks` — przenosi raw secret do `vault.secrets`, audytuje `webhook.created/updated/deleted`, redaguje `secret_ref` z details
- funkcje `get_smtp_password_for_runtime()` i `get_webhook_secret(_secret_ref)` (`SECURITY DEFINER`) udostępnione dla edge functions
- komponent `SettingsHistoryList` przepięty na `setting_history` z filtrem `domain` + opcjonalnym `keys`; sekcja "Historia zmian" dodana na stronach Branding, SMTP, Registration, Auth (MFA + Providers), Maintenance
- storage hardening: polityki RLS na `storage.objects` dla bucketów `avatars` i `branding` blokują listing katalogu (lint `0025_public_bucket_allows_listing`)

### Added (Phase 2 hardening — 2026-04-19)
- migracje C-05/C-07: rename `branding_themes.color_data → tokens_json`, `webhooks.secret → secret_ref`
- migracje C-07: dodano `webhooks.timeout_seconds` (default 10) i `webhooks.retry_count` (default 3)
- migracja C-07: zdefiniowano funkcję trigger `normalize_webhook_secret_ref()` przenoszącą sekret do `vault.secrets` (UUID zapisany w `secret_ref`)
- migracja C-08: zdefiniowano funkcję trigger `audit_webhook_change()` do logowania zmian webhooków
- migracja C-08: zdefiniowano funkcję trigger `log_settings_change()` do historii zmian `app_settings`
- weryfikacja E2E zapisu brandingu (`tokens_json`) i webhooków (`secret_ref`) na produkcji

### Known gaps po Phase 3
- tabele `migration_jobs`, `connection_profiles_meta`, `backup_catalog`, `restore_jobs`, `app_releases`, `system_modules`, `feature_flags`, `workspaces`, `workspace_memberships` nadal nie istnieją w DB (backlog Etap 7C i post-MVP)
- `SettingsHistoryList` pokazuje pełny JSON `old_value`/`new_value` — brak diffa kluczy (backlog UX)
- brak indeksu `(setting_domain, setting_key, changed_at desc)` na `setting_history` (backlog wydajnościowy)

### Added
- pełna implementacja auth: login, register, forgot/reset password, Google OAuth, MFA/TOTP
- onboarding redirect po pierwszym logowaniu
- blokada logowania dla suspended/deleted userów
- komplet reusable components: PageHeader, DataTable, ConfirmDialog, PermissionGate, StatusBadge, EmptyState, LoadingState, ErrorState
- RBAC: tabele permissions, role_permissions, user_roles z pełnym enforcement
- self-lockout prevention — trigger prevent_last_super_admin_loss()
- trigger prevent_critical_permission_removal()
- user self-service: profile, avatar upload, settings, notifications, logs, about
- admin panel: users list, user details, status transitions, bulk operations, role/group assignment, CSV export
- groups: CRUD, member assignments
- audit log z IP tracking i pełnym logowaniem akcji krytycznych
- branding & themes: CSS variables, dark/light/system, asset upload, aktywacja theme
- system settings: app_settings, registration_settings, auth_providers, smtp_settings (vault), email_templates, maintenance mode
- webhooks: webhook_events catalog, dispatch-webhook Edge Function z HMAC, timeout, retry + exponential backoff
- runtime bootstrap: setup wizard, /api/bootstrap/status|test-connection|initialize
- backup/restore manager: backup_catalog, restore_jobs, preflight checks, compatibility checks, audit
- DB Migration Manager backend: migration_jobs, connection_profiles_meta, /api/migrations/* endpoints
- React Error Boundaries dla sekcji admin i user
- 18 testów (9 security P0, 6 backup preflight, 2 bootstrap, 1 example)
- .env.example dla onboardingu deweloperów

### Changed
- webhook_events: oddzielna tabela katalogu event codes (wcześniej inline w dispatch-webhook)
- dispatch-webhook: retry z exponential backoff, attempt_number w webhook_logs
- test-smtp: rozszerzony o pełne SMTP handshake (EHLO/AUTH)
- db-management Edge Function: preflight checks przed import-data
- audit_logs RLS: usunięto client INSERT policy — wymagany service role
- nazwy kolumn częściowo ujednolicone z DB_SCHEMA.md: `secret_ref` i `tokens_json` zaaplikowane (Phase 2). `setting_history` jako tabela nadal nie istnieje.

### Security
- cofnięto client INSERT policy na audit_logs — tylko service role może zapisywać
- webhook secret przechowywany w vault (wzorzec jak SMTP password)
- 9 testów bezpieczeństwa z SECURITY.md: RLS isolation, suspended/deleted block, last super_admin, provider safety, secret masking, maintenance mode bypass

### Fixed
- ESLint errors: zbędne escape chars w server/backups/service.ts i src/lib/backupsApi.ts
- unused eslint-disable directive w server/api-server.ts
- useEffect missing dependencies w ColorPicker.tsx i SetupWizardPage.tsx

---

## [0.1.1-alpha] - Unreleased

### Added
- projekt modułu Runtime Bootstrap dla konfiguracji połączenia z Supabase,
- projekt setup wizarda uruchamianego przy braku poprawnej konfiguracji DB,
- projekt Backup / Restore Manager z wersjonowaniem backupów,
- projekt DB Migration Manager dla migracji do managed i self-hosted Supabase,
- model backup compatibility oparty o app_version i db_schema_version.

### Security
- dodano zasady maskowania runtime connection secrets,
- dodano preflight i compatibility checks dla restore i migracji,
- dodano wymagania audit log dla operacji DB.

---

## [0.1.0-alpha] - Unreleased

### Added
- definicja produktu Core Admin Panel jako platformowego startera
- jawny kontrakt Lovable / Codex
- zakres MVP obejmujący auth, user area, admin area, RBAC, audit, branding i settings
- model danych dla users, roles, permissions, groups, notifications, settings, webhooków i themes
- zasady reusable infrastructure
- zasady bezpieczeństwa i RLS
- plan etapów i backlog z ownerami

### Changed
- doprecyzowano podział odpowiedzialności między warstwą produktu i implementacji
- doprecyzowano obszary chronione przed zmianami Codex
- doprecyzowano model statusów użytkownika
- doprecyzowano safety rules dla auth providers i super_admin

### Security
- dodano krytyczne reguły nieprzekraczalne
- dodano zasady maskowania sekretów
- dodano self-lockout prevention
- dodano wymóg backend validation dla akcji krytycznych

### Planned
- app shell
- auth i onboarding
- RBAC
- admin users
- groups
- audit
- settings
- webhooks
- hardening
