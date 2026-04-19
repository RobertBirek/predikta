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

## Znane luki audytu (do domknięcia)
- policy `audit_logs INSERT` dla roli `authenticated` nadal aktywna w produkcji — wbrew planowi C-03 (audit log miał być zapisywany wyłącznie przez `service_role` lub funkcję `log_audit_event`).
- zdefiniowane funkcje trigger (`audit_webhook_change`, `log_settings_change`) **nie są podpięte** — audit zmian webhooków i settings odbywa się obecnie inline w warstwie UI (`auditSafe`).
- backlog: stworzyć `log_audit_event()` (security definer) i odebrać INSERT roli `authenticated`.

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
