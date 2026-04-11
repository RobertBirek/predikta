## Cel dokumentu
Zdefiniować minimalne i obowiązkowe standardy bezpieczeństwa dla projektu Core Admin Panel.

## Zasady nadrzędne
- bezpieczeństwo jest częścią architektury,
- operacje uprzywilejowane nie mogą działać wyłącznie w kliencie,
- każda krytyczna zmiana musi być autoryzowana i audytowana,
- sekrety nie mogą być odczytywane wprost po zapisaniu,
- RBAC i RLS muszą działać spójnie.

## Krytyczne reguły nieprzekraczalne
- nie wolno utracić ostatniego super_admina,
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania,
- nie wolno ujawniać sekretów SMTP i webhooków po zapisaniu,
- nie wolno wykonywać krytycznych admin update tylko po stronie klienta,
- maintenance mode nie może zablokować administratora z prawidłowym dostępem,
- audit log nie może być dowolnie modyfikowany z UI.

## Obszary krytyczne
- auth providers
- role i permissions
- statusy użytkowników
- SMTP
- maintenance mode
- webhooks
- branding z custom CSS
- audit log

## Wymagania minimalne

### Auth
- email/password,
- Google OAuth,
- MFA/TOTP,
- reset hasła,
- blokada dla suspended i deleted,
- walidacja onboarding flow.

### Access Control
- RLS włączone,
- backend checks dla operacji krytycznych,
- permission checks zarówno dla UI, jak i backendu,
- brak zaufania do samego klienta.

### Secrets
- sekrety przechowywane po stronie backendowej,
- klient dostaje tylko stan maskowany,
- zmiany sekretów nie zapisują pełnych wartości do logów.

### Audit
Obowiązkowo logować:
- tworzenie, edycję i soft-delete użytkownika,
- zmianę statusu użytkownika,
- przypisanie ról,
- zmianę permissions,
- zmianę settings,
- zmianę auth providers,
- zmianę SMTP,
- zmianę webhooków,
- aktywację motywu,
- włączenie i wyłączenie maintenance mode.
