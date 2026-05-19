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

## Zasada właściciela zadania
Każde zadanie ma owner:
- Lovable
- Codex
- Shared

---

## Epic 0 — Fundament domeny
Status: done

- [x] P0 | Shared | Zdefiniować statusy użytkownika
- [x] P0 | Shared | Zdefiniować role i permissiony
- [x] P0 | Shared | Ustalić krytyczne safety rules
- [x] P0 | Codex | Przygotować seed data
- [x] P0 | Shared | Uzgodnić granice Lovable / Codex

## Epic 1 — App Shell
Status: done

- [x] P0 | Lovable | Zaprojektować layout publiczny
- [x] P0 | Lovable | Zaprojektować UserLayout
- [x] P0 | Lovable | Zaprojektować AdminLayout
- [x] P0 | Lovable | Ułożyć sidebar i breadcrumbs
- [x] P0 | Lovable | Zdefiniować page structure
- [x] P0 | Codex | Wdrożyć routing i guards bez zmiany UX

## Epic 2 — Auth i onboarding
Status: done

- [x] P0 | Lovable | Dopracować flow auth i onboarding
- [x] P0 | Codex | Wdrożyć login/register/forgot/reset
- [x] P0 | Codex | Wdrożyć Google OAuth
- [x] P0 | Codex | Wdrożyć MFA/TOTP
- [x] P0 | Codex | Wdrożyć onboarding redirect
- [x] P0 | Codex | Zablokować suspended/deleted user

## Epic 3 — Reusable infrastructure
Status: done

- [x] P0 | Lovable | Zaprojektować PageHeader
- [x] P0 | Lovable | Zaprojektować DataTable pattern
- [x] P0 | Lovable | Zaprojektować ConfirmDialog
- [x] P0 | Lovable | Zaprojektować StatusBadge
- [x] P0 | Lovable | Zaprojektować Empty/Loading/Error states
- [x] P0 | Codex | Wdrożyć reusable components bez zmiany design systemu

## Epic 4 — RBAC
Status: done

- [x] P0 | Lovable | Zaprojektować ekran roles i permission matrix
- [x] P0 | Codex | Wdrożyć `permissions`
- [x] P0 | Codex | Wdrożyć `role_permissions`
- [x] P0 | Codex | Wdrożyć `user_roles`
- [x] P0 | Codex | Dodać permission checks
- [x] P0 | Codex | Dodać self-lockout prevention
- [x] P0 | Codex | Dodać audit log zmian ról

## Epic 5 — User self-service
Status: done

- [x] P0 | Lovable | Ułożyć profile page
- [x] P0 | Lovable | Ułożyć settings page
- [x] P1 | Lovable | Ułożyć notifications page
- [x] P1 | Lovable | Ułożyć logs page
- [x] P2 | Lovable | Ułożyć about page
- [x] P0 | Codex | Wdrożyć `profiles`
- [x] P0 | Codex | Wdrożyć avatar upload
- [x] P1 | Codex | Wdrożyć user settings logic
- [x] P1 | Codex | Wdrożyć notifications logic

## Epic 6 — Admin Users
Status: done

- [x] P0 | Lovable | Zaprojektować users list
- [x] P1 | Lovable | Zaprojektować user details
- [x] P0 | Codex | Wdrożyć edge function `admin-users`
- [x] P0 | Codex | Wdrożyć users list backend
- [x] P0 | Codex | Wdrożyć change status flow
- [x] P0 | Codex | Wdrożyć role assignment
- [x] P0 | Codex | Wdrożyć group assignment
- [x] P1 | Codex | Wdrożyć CSV export
- [x] P0 | Codex | Dodać audit log dla akcji users

## Epic 7 — Groups
Status: done

- [x] P1 | Lovable | Zaprojektować groups screen
- [x] P1 | Codex | Wdrożyć `groups`
- [x] P1 | Codex | Wdrożyć `user_groups`
- [x] P1 | Codex | Wdrożyć CRUD groups
- [x] P1 | Codex | Wdrożyć member assignments

## Epic 8 — Audit
Status: done

- [x] P1 | Lovable | Zaprojektować audit log screen
- [x] P0 | Codex | Wdrożyć `audit_logs`
- [x] P0 | Codex | Wdrożyć `logAuditEvent()`
- [x] P1 | Codex | Wdrożyć filtrowanie i szczegóły

## Epic 9 — Branding i themes
Status: done

- [x] P1 | Lovable | Zaprojektować branding screen
- [x] P1 | Lovable | Zaprojektować themes flow
- [x] P1 | Codex | Wdrożyć `branding_settings`
- [x] P1 | Codex | Wdrożyć `branding_themes`
- [x] P1 | Codex | Wdrożyć asset upload
- [x] P1 | Codex | Wdrożyć aktywację theme

## Epic 10 — System Settings
Status: done

- [x] P1 | Lovable | Ułożyć sekcje settings
- [x] P1 | Codex | Wdrożyć `app_settings`
- [x] P1 | Codex | Wdrożyć `registration_settings`
- [x] P1 | Codex | Wdrożyć `auth_providers`
- [x] P1 | Codex | Wdrożyć `smtp_settings`
- [x] P1 | Codex | Wdrożyć `email_templates`
- [x] P0 | Codex | Wdrożyć maintenance mode
- [x] P0 | Codex | Dodać safety validations providerów i maintenance

## Epic 11 — Webhooks
Status: done

- [x] P1 | Lovable | Zaprojektować webhooks screen
- [x] P1 | Lovable | Zaprojektować webhook logs view
- [x] P1 | Codex | Wdrożyć `webhook_events`
- [x] P1 | Codex | Wdrożyć `webhooks`
- [x] P1 | Codex | Wdrożyć `webhook_logs`
- [x] P1 | Codex | Wdrożyć `dispatch-webhook`
- [x] P1 | Codex | Dodać HMAC, timeout, retry

## Epic 12 — Hardening
Status: done

- [x] P0 | Codex | Testy RLS
- [x] P0 | Codex | Testy permissions
- [x] P0 | Codex | Last super_admin protection
- [x] P0 | Codex | Login provider safety
- [x] P0 | Codex | Secret masking
- [x] P0 | Codex | Mixed bulk actions validation
- [x] P0 | Codex | C-03: `log_audit_event()` + odebranie INSERT na `audit_logs` od `authenticated`
- [x] P0 | Codex | Triggery `audit_table_change` (smtp/branding/auth_providers/registration) + `log_settings_change` (app_settings)
- [x] P0 | Codex | Tabele `setting_history` i `webhook_events` + RLS i UI binding
- [x] P0 | Codex | Storage hardening bucketów `avatars`/`branding` (lint 0025)
- [x] P1 | Codex | Indeks `(setting_domain, setting_key, changed_at desc)` na `setting_history`
- [x] P1 | Lovable | Diff zmienionych pól + rozwijane szczegóły w `SettingsHistoryList`
- [x] P0 | Codex | Smoke tests kluczowych flow (route guards, onboarding, UI states — Phase 3)

## Epic 13 — Po MVP
Status: done

- [x] P2 | Lovable | Zaprojektować `/admin/modules`
- [x] P2 | Codex | Wdrożyć `system_modules`
- [x] P2 | Shared | Przygotować placeholder pod workspaces
- [x] P2 | Shared | Przygotować placeholder pod feature flags

## Epic 14 — Runtime Bootstrap
Status: done

- [x] P0 | Lovable | Zaprojektować setup wizard dla konfiguracji DB
- [x] P0 | Codex | Dodać `GET /api/bootstrap/status`
- [x] P0 | Codex | Dodać `POST /api/bootstrap/test-connection`
- [x] P0 | Codex | Dodać `POST /api/bootstrap/initialize`
- [x] P0 | Codex | Dodać serwerowy runtime config
- [x] P0 | Codex | Dodać walidację zgodności schematu i wersji aplikacji

## Epic 15 — Backup / Restore Manager
Status: done

- [x] P1 | Lovable | Zaprojektować ekran listy backupów
- [x] P1 | Lovable | Zaprojektować ekran szczegółów backupu
- [x] P1 | Lovable | Zaprojektować restore flow
- [x] P0 | Codex | Dodać backup manifest i lokalny katalog backupów
- [x] P0 | Codex | Dodać create backup
- [x] P0 | Codex | Dodać list backups
- [x] P0 | Codex | Dodać restore backup
- [x] P0 | Codex | Dodać set_default
- [x] P0 | Codex | Dodać compatibility checks (preflight)
- [x] P0 | Codex | Dodać restore jobs i audit log

## Epic 16 — DB Migration Manager
Status: done

- [x] P1 | Lovable | Zaprojektować ekran migracji DB
- [x] P1 | Lovable | Zaprojektować ekran statusów migration jobs
- [x] P0 | Codex | Dodać profile połączeń docelowych (`connection_profiles_meta`)
- [x] P0 | Codex | Dodać migration preflight
- [x] P0 | Codex | Dodać export/restore pipeline (endpoints `/api/migrations/*`)
- [x] P0 | Codex | Dodać storage sync step
- [x] P0 | Codex | Dodać cutover aktywnego runtime profile (endpoint `/api/migrations/jobs/:id/cutover`)
- [x] P0 | Codex | Dodać post-check i rollback guidance

## Epic 17 — DX / Tooling (Phase 4)
Status: done

- [x] P1 | Claude Code | TypeScript strict mode (`strict: true` w tsconfig.json + tsconfig.app.json)
- [x] P1 | Claude Code | Code splitting — `manualChunks` w vite.config.ts (1 chunk 1.46 MB → 6 chunków)
- [~] P2 | Claude Code | Vite plugin upgrade (`@vitejs/plugin-react-swc`) — skip, v3 nie wspiera Vite 8, brak kompatybilnego zamiennika
- [~] P2 | Claude Code | Browserslist update — skip, `bun` niedostępny w tym środowisku

## Epic 18 — Dokumentacja self-hosted (2026-05-19)
Status: done
Owner: Claude Code

- [x] P0 | Claude Code | Stworzono LOVABLE_PROJECT_KNOWLEDGE.md — gotowy kanon zasad dla Lovable
- [x] P0 | Claude Code | Zaktualizowano AGENTS.md: sekcja o self-hosted Supabase i zakazie Lovable Supabase Cloud
- [x] P1 | Claude Code | Zaktualizowano PRD.md: status infrastruktury (self-hosted done, Lovable Cloud: nie używany)
- [x] P1 | Claude Code | Zaktualizowano README.md: tabela zmiennych ENV z ostrzeżeniem o service_role_key
- [x] P1 | Claude Code | Zaktualizowano API.md: sekcja zasad dostępu (admincore-api, brak sekretów w UI)
- [x] P1 | Claude Code | Zaktualizowano SECURITY.md: sekcja sekretów i zmiennych środowiskowych
- [x] P1 | Claude Code | Zaktualizowano DB_SCHEMA.md: zasada DB_SCHEMA vs DOMAIN_MODEL
- [x] P1 | Claude Code | Zaktualizowano PLAN.md: status infrastruktury
- [x] P1 | Claude Code | Zaktualizowano CHANGELOG.md: wpis o dokumentacji self-hosted

## Epic 19 — AI Providers Foundation (2026-05-19)
Status: done
Owner: Claude Code

- [x] P1 | Claude Code | Migracja 20260519130000: tabele ai_providers, ai_provider_models, ai_model_pricing, ai_provider_budgets, ai_provider_usage_snapshots, ai_provider_sync_jobs, fx_rates
- [x] P1 | Claude Code | Migracja 20260519131000: RLS — SELECT za `has_permission`, wszystkie zapisy service_role
- [x] P1 | Claude Code | Migracja 20260519132000: 7 permisji kategorii `ai`, grant do super_admin
- [x] P1 | Claude Code | Migracja 20260519133000: widok `ai_providers_safe` (security_invoker, brak secret_ref, has_secret)
- [x] P0 | Claude Code | Migracja 20260519134000: vault helpers SECURITY DEFINER (upsert/get/delete), service_role only
- [x] P1 | Claude Code | Edge Function `ai-providers`: 10 akcji (CRUD + test_connection + sync_models/pricing/fx_rates)
- [x] P1 | Claude Code | Provider adapters: openai_native, openai_compatible, anthropic_native, google_native, local_runtime, custom
- [x] P1 | Claude Code | NBP FX rates sync (bez blokowania przy błędzie zewnętrznym)
- [x] P1 | Claude Code | `src/lib/aiProvidersApi.ts`: typy, zod schemas, sanitizeAiProviderRow, calculatePricePln, API functions
- [x] P1 | Claude Code | `src/pages/admin/settings/AiProvidersSettingsPage.tsx`: minimalna strona (lista, create/edit dialog, test, sync)
- [x] P1 | Claude Code | Rozszerzono AuditAction (11 nowych event types)
- [x] P1 | Claude Code | Rozszerzono AppPermission (7 typów ai.*), APP_ROUTES, AdminSettingsLayout, App.tsx
- [x] P1 | Claude Code | 10 testów w `src/test/security/aiProviders.test.ts`
- [x] P1 | Claude Code | Zaktualizowano DB_SCHEMA.md, API.md, SECURITY.md, PLAN.md, TASKS.md, CHANGELOG.md, README.md
