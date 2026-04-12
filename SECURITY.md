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
