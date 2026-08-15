---
name: predikta-security-check
description: Checklista niezmienników SECURITY.md do sprawdzenia przed zmianą kodu krytycznego (auth, RBAC, sekrety, audit, webhooki, maintenance mode). Używaj, gdy zmiana dotyka uprawnień, sekretów, audit logu lub operacji administracyjnych.
---

# Niezmienniki bezpieczeństwa Predikty

Przed i po zmianie kodu krytycznego sprawdź poniższe niezmienniki (źródło: `SECURITY.md`). Jeśli naruszasz którykolwiek, zatrzymaj się i przemyśl projekt zmiany.

## Sekrety

- `SUPABASE_SERVICE_ROLE_KEY` jest server-only — nigdy przez Vite env ani kod klienta.
- Sekrety SMTP, webhooków i API providerów AI trzymane w `vault.secrets` (tylko `secret_ref` w tabeli).
- Odczyt sekretów do UI jest maskowany (`has_secret`, brak pełnej wartości).
- Brak sekretów w `audit_logs` i `setting_history` (triggery redagują `auth_providers.config`, `smtp_settings.password`, `webhooks.secret_ref`).

## Audyt

- `audit_logs` nie ma polityki INSERT dla `authenticated`. Wpisy tylko przez:
  1. `log_audit_event()` — SECURITY DEFINER, self-service (`user.login`, `user.logout`, `profile.updated`),
  2. triggery DB (SECURITY DEFINER),
  3. `log_audit_event_as()` — service_role only,
  4. zaufane inserty backend/Edge.
- Nie dodawaj klientowego zapisu audytu.

## RBAC i safety rules

- Nie utracić ostatniego `super_admin` (trigger `trg_prevent_last_super_admin_loss`).
- Nie wyłączyć wszystkich metod logowania (trigger `trg_prevent_last_auth_provider_disabled`).
- Maintenance mode nie może zablokować admina.
- Aktor nie-`super_admin` nie może mutować konta `super_admin` (edge `admin-users`, `ensureActorMayMutateTarget`).
- Krytyczne akcje: backend check + RLS + audit, nie sam UI.

## Webhooki / SSRF

- `evaluateWebhookUrlSafety()`: tylko `http(s)`, brak loopback/prywatnych/link-local (w tym `169.254.169.254`), hosty z FQDN, odrzuć `*.internal`/`*.local`.

## Pytania weryfikacyjne przy każdej większej zmianie

- Jakie encje i role dotyczy? Jakie permissiony są potrzebne?
- Czy wymaga backend action, czy wystarczy klient?
- Czy wymaga wpisu do audit logu? Którą zaufaną ścieżką?
- Czy wnosi ryzyko wycieku sekretu lub self-lockout?

Po zmianie uruchom `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`.
