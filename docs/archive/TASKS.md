# TASKS.md

## Legendy
Priorytety:
- P0 — krytyczne dla MVP
- P1 — ważne dla MVP
- P2 — po MVP

Statusy:
- planned
- in_progress
- blocked
- done

---

## Epic 0 — Fundament domeny
Status: done

- [x] P0 | Zdefiniować statusy użytkownika
- [x] P0 | Zdefiniować role i permissiony
- [x] P0 | Ustalić krytyczne safety rules
- [x] P0 | Przygotować seed data
- [x] P0 | Uzgodnić granice odpowiedzialności

## Epic 1 — App Shell
Status: done

- [x] P0 | Zaprojektować layout publiczny
- [x] P0 | Zaprojektować UserLayout
- [x] P0 | Zaprojektować AdminLayout
- [x] P0 | Ułożyć sidebar i breadcrumbs
- [x] P0 | Zdefiniować page structure
- [x] P0 | Wdrożyć routing i guards bez zmiany UX

## Epic 2 — Auth i onboarding
Status: done

- [x] P0 | Dopracować flow auth i onboarding
- [x] P0 | Wdrożyć login/register/forgot/reset
- [x] P0 | Wdrożyć Google OAuth
- [x] P0 | Wdrożyć MFA/TOTP
- [x] P0 | Wdrożyć onboarding redirect
- [x] P0 | Zablokować suspended/deleted user

## Epic 3 — Reusable infrastructure
Status: done

- [x] P0 | Zaprojektować PageHeader
- [x] P0 | Zaprojektować DataTable pattern
- [x] P0 | Zaprojektować ConfirmDialog
- [x] P0 | Zaprojektować StatusBadge
- [x] P0 | Zaprojektować Empty/Loading/Error states
- [x] P0 | Wdrożyć reusable components bez zmiany design systemu

## Epic 4 — RBAC
Status: done

- [x] P0 | Zaprojektować ekran roles i permission matrix
- [x] P0 | Wdrożyć `permissions`
- [x] P0 | Wdrożyć `role_permissions`
- [x] P0 | Wdrożyć `user_roles`
- [x] P0 | Dodać permission checks
- [x] P0 | Dodać self-lockout prevention
- [x] P0 | Dodać audit log zmian ról

## Epic 5 — User self-service
Status: done

- [x] P0 | Ułożyć profile page
- [x] P0 | Ułożyć settings page
- [x] P1 | Ułożyć notifications page
- [x] P1 | Ułożyć logs page
- [x] P2 | Ułożyć about page
- [x] P0 | Wdrożyć `profiles`
- [x] P0 | Wdrożyć avatar upload
- [x] P1 | Wdrożyć user settings logic
- [x] P1 | Wdrożyć notifications logic

## Epic 6 — Admin Users
Status: done

- [x] P0 | Zaprojektować users list
- [x] P1 | Zaprojektować user details
- [x] P0 | Wdrożyć edge function `admin-users`
- [x] P0 | Wdrożyć users list backend
- [x] P0 | Wdrożyć change status flow
- [x] P0 | Wdrożyć role assignment
- [x] P0 | Wdrożyć group assignment
- [x] P1 | Wdrożyć CSV export
- [x] P0 | Dodać audit log dla akcji users

## Epic 7 — Groups
Status: done

- [x] P1 | Zaprojektować groups screen
- [x] P1 | Wdrożyć `groups`
- [x] P1 | Wdrożyć `user_groups`
- [x] P1 | Wdrożyć CRUD groups
- [x] P1 | Wdrożyć member assignments

## Epic 8 — Audit
Status: done

- [x] P1 | Zaprojektować audit log screen
- [x] P0 | Wdrożyć `audit_logs`
- [x] P0 | Wdrożyć `logAuditEvent()`
- [x] P1 | Wdrożyć filtrowanie i szczegóły

## Epic 9 — Branding i themes
Status: done

- [x] P1 | Zaprojektować branding screen
- [x] P1 | Zaprojektować themes flow
- [x] P1 | Wdrożyć `branding_settings`
- [x] P1 | Wdrożyć `branding_themes`
- [x] P1 | Wdrożyć asset upload
- [x] P1 | Wdrożyć aktywację theme

## Epic 10 — System Settings
Status: done

- [x] P1 | Ułożyć sekcje settings
- [x] P1 | Wdrożyć `app_settings`
- [x] P1 | Wdrożyć `registration_settings`
- [x] P1 | Wdrożyć `auth_providers`
- [x] P1 | Wdrożyć `smtp_settings`
- [x] P1 | Wdrożyć `email_templates`
- [x] P0 | Wdrożyć maintenance mode
- [x] P0 | Dodać safety validations providerów i maintenance

## Epic 11 — Webhooks
Status: done

- [x] P1 | Zaprojektować webhooks screen
- [x] P1 | Zaprojektować webhook logs view
- [x] P1 | Wdrożyć `webhook_events`
- [x] P1 | Wdrożyć `webhooks`
- [x] P1 | Wdrożyć `webhook_logs`
- [x] P1 | Wdrożyć `dispatch-webhook`
- [x] P1 | Dodać HMAC, timeout, retry

## Epic 12 — Hardening
Status: done

- [x] P0 | Testy RLS
- [x] P0 | Testy permissions
- [x] P0 | Last super_admin protection
- [x] P0 | Login provider safety
- [x] P0 | Secret masking
- [x] P0 | Mixed bulk actions validation
- [x] P0 | C-03: `log_audit_event()` + odebranie INSERT na `audit_logs` od `authenticated`
- [x] P0 | Triggery `audit_table_change` (smtp/branding/auth_providers/registration) + `log_settings_change` (app_settings)
- [x] P0 | Tabele `setting_history` i `webhook_events` + RLS i UI binding
- [x] P0 | Storage hardening bucketów `avatars`/`branding` (lint 0025)
- [x] P1 | Indeks `(setting_domain, setting_key, changed_at desc)` na `setting_history`
- [x] P1 | Diff zmienionych pól + rozwijane szczegóły w `SettingsHistoryList`
- [x] P0 | Smoke tests kluczowych flow (route guards, onboarding, UI states — Phase 3)

## Epic 13 — Po MVP
Status: done

- [x] P2 | Zaprojektować `/admin/modules`
- [x] P2 | Wdrożyć `system_modules`
- [x] P2 | Przygotować placeholder pod workspaces
- [x] P2 | Przygotować placeholder pod feature flags

## Epic 14 — Runtime Bootstrap
Status: done

- [x] P0 | Zaprojektować setup wizard dla konfiguracji DB
- [x] P0 | Dodać `GET /api/bootstrap/status`
- [x] P0 | Dodać `POST /api/bootstrap/test-connection`
- [x] P0 | Dodać `POST /api/bootstrap/initialize`
- [x] P0 | Dodać serwerowy runtime config
- [x] P0 | Dodać walidację zgodności schematu i wersji aplikacji

## Epic 15 — Backup / Restore Manager
Status: done

- [x] P1 | Zaprojektować ekran listy backupów
- [x] P1 | Zaprojektować ekran szczegółów backupu
- [x] P1 | Zaprojektować restore flow
- [x] P0 | Dodać backup manifest i lokalny katalog backupów
- [x] P0 | Dodać create backup
- [x] P0 | Dodać list backups
- [x] P0 | Dodać restore backup
- [x] P0 | Dodać set_default
- [x] P0 | Dodać compatibility checks (preflight)
- [x] P0 | Dodać restore jobs i audit log

## Epic 16 — DB Migration Manager
Status: done

- [x] P1 | Zaprojektować ekran migracji DB
- [x] P1 | Zaprojektować ekran statusów migration jobs
- [x] P0 | Dodać profile połączeń docelowych (`connection_profiles_meta`)
- [x] P0 | Dodać migration preflight
- [x] P0 | Dodać export/restore pipeline (endpoints `/api/migrations/*`)
- [x] P0 | Dodać storage sync step
- [x] P0 | Dodać cutover aktywnego runtime profile (endpoint `/api/migrations/jobs/:id/cutover`)
- [x] P0 | Dodać post-check i rollback guidance

## Epic 17 — DX / Tooling (Phase 4)
Status: done

- [x] P1 | TypeScript strict mode (`strict: true` w tsconfig.json + tsconfig.app.json)
- [x] P1 | Code splitting — `manualChunks` w vite.config.ts (1 chunk 1.46 MB → 6 chunków)
- [~] P2 | Vite plugin upgrade (`@vitejs/plugin-react-swc`) — skip, v3 nie wspiera Vite 8, brak kompatybilnego zamiennika
- [~] P2 | Browserslist update — skip, `bun` niedostępny w tym środowisku

## Epic 18 — Dokumentacja self-hosted (2026-05-19)
Status: done

- [x] P0 | Stworzono dokumentację z gotowym kanonem zasad
- [x] P0 | Zaktualizowano AGENTS.md: sekcja o self-hosted Supabase i zakazie Supabase Cloud
- [x] P1 | Zaktualizowano PRD.md: status infrastruktury (self-hosted done, Supabase Cloud: nie używany)
- [x] P1 | Zaktualizowano README.md: tabela zmiennych ENV z ostrzeżeniem o service_role_key
- [x] P1 | Zaktualizowano API.md: sekcja zasad dostępu (admincore-api, brak sekretów w UI)
- [x] P1 | Zaktualizowano SECURITY.md: sekcja sekretów i zmiennych środowiskowych
- [x] P1 | Zaktualizowano DB_SCHEMA.md: zasada DB_SCHEMA vs DOMAIN_MODEL
- [x] P1 | Zaktualizowano PLAN.md: status infrastruktury
- [x] P1 | Zaktualizowano CHANGELOG.md: wpis o dokumentacji self-hosted

## Epic 19 — AI Providers Foundation (2026-05-19)
Status: done

- [x] P1 | Migracja 20260519130000: tabele ai_providers, ai_provider_models, ai_model_pricing, ai_provider_budgets, ai_provider_usage_snapshots, ai_provider_sync_jobs, fx_rates
- [x] P1 | Migracja 20260519131000: RLS — SELECT za `has_permission`, wszystkie zapisy service_role
- [x] P1 | Migracja 20260519132000: 7 permisji kategorii `ai`, grant do super_admin
- [x] P1 | Migracja 20260519133000: widok `ai_providers_safe` (security_invoker, brak secret_ref, has_secret)
- [x] P0 | Migracja 20260519134000: vault helpers SECURITY DEFINER (upsert/get/delete), service_role only
- [x] P1 | Edge Function `ai-providers`: 10 akcji (CRUD + test_connection + sync_models/pricing/fx_rates)
- [x] P1 | Provider adapters: openai_native, openai_compatible, anthropic_native, google_native, local_runtime, custom
- [x] P1 | NBP FX rates sync (bez blokowania przy błędzie zewnętrznym)
- [x] P1 | `src/lib/aiProvidersApi.ts`: typy, zod schemas, sanitizeAiProviderRow, calculatePricePln, API functions
- [x] P1 | `src/pages/admin/settings/AiProvidersSettingsPage.tsx`: minimalna strona (lista, create/edit dialog, test, sync)
- [x] P1 | Rozszerzono AuditAction (11 nowych event types)
- [x] P1 | Rozszerzono AppPermission (7 typów ai.*), APP_ROUTES, AdminSettingsLayout, App.tsx
- [x] P1 | 10 testów w `src/test/security/aiProviders.test.ts`
- [x] P1 | Zaktualizowano DB_SCHEMA.md, API.md, SECURITY.md, PLAN.md, TASKS.md, CHANGELOG.md, README.md

---

## Backlog zmian schematu (z DB_SCHEMA.md)

Stan: zaplanowane, nieprzypisane do epik.

- [ ] `rate_limits` — tabela limitow
- [ ] `user_activity_log` — dziennik aktywnosci
- [ ] `sessions` — aktywne sesje
- [ ] `password_reset_tokens` — tokeny resetu
- [ ] `email_verification_log` — log weryfikacji
- [ ] `feature_request_votes` — glosy na funkcje
- [ ] `widget_templates` — szablony widgetow

## Wyczyszczone po weryfikacji

- [x] `migration_jobs` — już wdrożone
- [x] `connection_profiles_meta` — już wdrożone
- [x] `notifications.read_at` — już wdrożone
- [x] `profiles.locale` — już wdrożone
- [x] `profiles.last_login_at` — już wdrożone
- [x] `profiles.address_line_1`, `address_line_2` — już wdrożone
- [x] `profiles.account_status` — już wdrożone jako enum
- [x] `groups.is_active`, `created_by` — już wdrożone
- [x] `user_groups.assigned_by`, `assigned_at` — już wdrożone
- [x] `rate_limits` — już wdrożone jako wspólna tabela limitera + RPC
- [x] `system_modules.assigned_by`, `assigned_at` — już wdrożone
- [x] `user_roles.assigned_by`, `assigned_at` — już wdrożone
- [x] `audit_logs.ip_address` -> typ `inet` — już wdrożone
- [x] `webhooks.is_active` — pole już istnieje; backlog usunięty
- [x] `payment_providers.is_active` — nieaktualne; w DB jest `is_enabled`
- [x] `email_templates.slug` — już wdrożone
