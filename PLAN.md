# PLAN.md

## Cel planu
Dostarczyć stabilne MVP Core Admin Panel jako bazę dla kolejnych aplikacji.

## Zasada planowania
Najpierw stabilizujemy fundament, potem dokładamy moduły. Gdy pojawia się konflikt między szybkością a trwałością rdzenia, priorytet ma trwałość rdzenia.

## Właściciele etapów
- etapy produktowe, ekranowe i UX: Lovable
- etapy logiki, backendu, bezpieczeństwa i testów: Codex

---

## Etap 0 — Domena i zasady ✅
Owner: Lovable + Codex
Cel:
- ustalić encje,
- reguły biznesowe,
- statusy,
- permissions,
- granice odpowiedzialności.

## Etap 1 — App Shell ✅
Owner: Lovable
Zakres:
- layouty,
- routing,
- sidebar,
- breadcrumbs,
- page shell,
- struktura widoków.

## Etap 2 — Auth i onboarding ✅
Owner:
- UX i flow: Lovable
- implementacja: Codex

Zakres:
- login,
- register,
- reset,
- onboarding,
- route guards,
- redirects.

## Etap 3 — RBAC ✅
Owner:
- model produktu i UI ról: Lovable
- logika i backend enforcement: Codex

Zakres:
- roles,
- permissions,
- guards,
- backend checks,
- safety rules.

## Etap 4 — User self-service ✅
Owner:
- układ ekranów: Lovable
- implementacja i walidacje: Codex

Zakres:
- profile,
- settings,
- notifications,
- logs,
- about.

## Etap 5 — Admin Users i Groups ✅
Owner:
- ekrany, listy, details UX: Lovable
- CRUD, bulk actions, status transitions, backend: Codex

## Etap 6 — Audit ✅
Owner:
- ekran i czytelność: Lovable
- model logów i helpery: Codex

## Etap 7 — System Settings ✅
Owner:
- struktura sekcji i UX settings: Lovable
- backend, sekrety, walidacje, test connection: Codex

## Etap 7A — Runtime Bootstrap ✅
Owner:
- UX i flow: Lovable
- backend i walidacje: Codex

Zakres:
- bootstrap status endpoint,
- setup wizard,
- runtime config,
- attach existing DB,
- fresh init,
- restore init.

## Etap 7B — Backup / Restore ✅
Owner:
- ekran i flow: Lovable
- backup engine i restore engine: Codex

Zakres:
- backup manifest,
- backup catalog,
- create/list/delete/download/set_default,
- restore jobs,
- compatibility checks.

## Etap 7C — DB Migration ✅
Owner:
- migration UX: Lovable
- migration engine: Codex

Zakres:
- profile połączeń, ✅
- preflight, ✅
- export source, ✅
- restore target, ✅
- storage sync, ✅
- cutover, ✅
- rollback guidance. ✅

Uwaga: projekt działa na self-hosted VPS (Supabase self-hosted + Docker). Migracja do self-hosted zrealizowana.

## Etap 8 — Branding i themes ✅
Owner:
- cały UX themingu: Lovable
- zapis, walidacja i bezpieczne asset flows: Codex

## Etap 9 — Webhooks ✅
Owner:
- ekran, konfiguracja, logi widokowe: Lovable
- dispatch, HMAC, retry, logging: Codex

## Etap 10 — Hardening ✅
Owner: Codex
Zakres:
- RLS, ✅
- safety rules, ✅
- self-lockout prevention, ✅
- provider safety, ✅
- testy bezpieczeństwa P0, ✅
- C-03: `log_audit_event()` + odebranie `INSERT` na `audit_logs` od roli `authenticated`, ✅
- triggery `audit_table_change` (`smtp_settings`, `branding_settings`, `auth_providers`, `registration_settings`) + `log_settings_change` (`app_settings`) aktywne, ✅
- tabele `setting_history` i `webhook_events` utworzone i podpięte do UI, ✅
- storage hardening (lint `0025_public_bucket_allows_listing`) dla `avatars` i `branding`, ✅
- smoke tests (route guards, UI states, onboarding), ✅
- diff w `SettingsHistoryList` (zmienione klucze zamiast pełnego JSON-a), ✅
- indeks `(setting_domain, setting_key, changed_at desc)` na `setting_history`. ✅

## Etap 11 — Starter readiness ✅
Owner: Lovable + Codex + Claude Code
Cel:
- produkt nadaje się do ponownego użycia,
- UI jest spójne,
- backend jest bezpieczny,
- dokumentacja jest kompletna.

Zrealizowane:
- TypeScript strict mode (`strict: true`) ✅
- code splitting (6 chunków, vendor cache) ✅
- rozszerzenie pokrycia testami (81 testów, Phase 3) ✅

## Status infrastruktury (2026-05-19)
- Self-hosted Supabase: ✅ done
- Lovable Supabase Cloud: nie używany
- Starter readiness: ✅ done — LOVABLE_PROJECT_KNOWLEDGE.md stworzony, dokumentacja ujednolicona pod kanon self-hosted VPS

## Etap 12 — AI Providers Foundation ✅
Owner: Claude Code
Data: 2026-05-19

Cel: techniczny fundament konfiguracji providerów AI (brak AI Assistanta, czatu ani routingu zapytań).

Zrealizowane:
- 7 tabel (ai_providers, ai_provider_models, ai_model_pricing, ai_provider_budgets, ai_provider_usage_snapshots, ai_provider_sync_jobs, fx_rates) ✅
- RLS: SELECT wymaga permission, zapisy przez service_role ✅
- 7 permisji kategorii `ai`, grant dla super_admin ✅
- Widok `ai_providers_safe` (security_invoker, bez secret_ref) ✅
- Vault helper functions SECURITY DEFINER (service_role only) ✅
- Edge Function `ai-providers` (10 akcji, 6 adapterów providerów, NBP FX rates) ✅
- Frontend: `aiProvidersApi.ts`, `AiProvidersSettingsPage.tsx`, routing ✅
- Testy: 10 testów bezpieczeństwa i walidacji ✅
- Dokumentacja: DB_SCHEMA.md, API.md, SECURITY.md, TASKS.md zaktualizowane ✅
