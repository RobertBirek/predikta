---
name: predikta-security-check
description: Stosuj w Predikcie przy zmianach MFA, OAuth, uprawnień, RLS, audytu, sekretów, webhooków, prywatności, operacji administracyjnych, rozliczeń AI, kopii i odtwarzania.
---

# Niezmienniki bezpieczeństwa Predikty

Przed zmianą wskaż aktora, dozwolone działanie i skutki odmowy. Zweryfikuj reguły w `SECURITY.md` i `LEGAL_COMPLIANCE.md` z katalogu głównego. Przetestuj także bezpośredni REST, Node i Edge tam, gdzie obsługują tę samą operację.

## Sekrety

- `SUPABASE_SERVICE_ROLE_KEY` jest server-only — nigdy przez Vite env ani kod klienta.
- Sekrety SMTP, webhooków i API providerów AI trzymane w `vault.secrets` (tylko `secret_ref` w tabeli).
- Odczyt sekretów do UI jest maskowany (`has_secret`, brak pełnej wartości).
- Brak sekretów w `audit_logs` i `setting_history` (triggery redagują `auth_providers.config`, `smtp_settings.password`, `webhooks.secret_ref`).
- Dla AI czytaj `ai_providers_safe` przez Edge. Pole `config` ma zamknięty zbiór kluczy. Zmiany dostawcy, limitu, klucza Vault i audytu wykonuje `mutate_ai_provider` w jednej transakcji. Zmiana limitu wymaga `ai.budget.manage`. Sprawdź wycofanie zmian po awarii audytu.

## Audyt

- `audit_logs` nie ma polityki INSERT dla `authenticated`. Wpisy tylko przez:
  1. `log_audit_event()` — SECURITY DEFINER, self-service (`user.login`, `user.logout`, `profile.updated`),
  2. triggery DB (SECURITY DEFINER),
  3. `log_audit_event_as()` — service_role only,
  4. `record_restore_drill_audit()` — tylko `service_role`, kontrolowana kolejność zdarzeń,
  5. zaufane inserty backend/Edge.
- Nie dodawaj klientowego zapisu audytu.

## RBAC i safety rules

- Nie utracić ostatniego `super_admin` (trigger `trg_prevent_last_super_admin_loss`).
- Nie wyłączyć wszystkich metod logowania (trigger `trg_prevent_last_auth_provider_disabled`).
- Maintenance mode nie może zablokować admina.
- Aktor nie-`super_admin` nie może mutować konta `super_admin` (edge `admin-users`, `ensureActorMayMutateTarget`).
- Krytyczne akcje: backend check + RLS + audit, nie sam UI.
- `get_session_policy()` ocenia aktywny profil, wiek i MFA bieżącej sesji. Błąd odczytu blokuje dostęp. Sprawdź możliwość potwierdzenia wieku po OAuth oraz konfiguracji i weryfikacji TOTP. Wymuszenie wymaga AAL2 i zweryfikowanego czynnika. Testuj także odświeżenie sesji i odebranie uprawnień.
- `set_mfa_setting` sprawdza `super_admin` i obowiązującą politykę w blokadzie. Przy wymuszonym MFA sesja AAL1 nie może go wyłączyć. Sprawdź próby bezpośredniego zapisu flag, zmianę klucza, usunięcie i stan po odmowie.
- Sprawdź role `anon`, właściciela, obcego użytkownika, administratora z samym `settings.read` oraz uprawnionego zarządzającego. Odczyt nie upoważnia do moderacji. Zapis przez `service_role` nie potwierdza skuteczności RLS.

## Webhooki / SSRF

- `evaluateWebhookUrlSafety()`: tylko `http(s)`, brak loopback/prywatnych/link-local (w tym `169.254.169.254`), hosty z FQDN, odrzuć `*.internal`/`*.local`.

## Płatne wywołania i operacje na danych

- `consent_given` dotyczy jednego wysłania do AI. Po wysłaniu nie ponawiaj automatycznie. Sprawdź klucz żądania per użytkownik przez 24 h, równoległe próby, limit PLN, ceny i kurs. Gdy brakuje wyceny płatnej operacji, wstrzymaj ją.
- Przykład: przy niepełnych licznikach dostawcy lub braku potwierdzenia zapisu sprawdź `ai_attempts`. `usage_unknown` i `outcome IS NULL` obciążają środki do końca miesiąca `Europe/Warsaw`. Trwająca rezerwacja obejmuje co najmniej dwie minuty także przy zmianie miesiąca.
- Zmiana `is_default_template` musi być atomowa dla pary wersji aplikacji i schematu. Zablokuj usunięcie kopii domyślnej. Retencja lokalna obejmuje tylko potwierdzone `source_kind=scheduled`, z zachowaniem trzech najnowszych na profil i kopii domyślnych.
- Restore: weryfikacja uprawnień, zgodności, podpisu i sum, preflight, potwierdzenie i audyt. Przy zmianie RLS porównaj `deploy/scripts/lib/restore-drill-verify.sql`. Testuj na jednorazowych danych; odtworzenie i publikacja wymagają osobnego zlecenia.

Weryfikacja: `PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh`, następnie `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`. Rozróżnij kontrolę statyczną i wyniki wykonanych testów.
