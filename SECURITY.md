# SECURITY.md

## Zasady nadrzędne
- Operacje uprzywilejowane nie mogą opierać się tylko na kliencie.
- Sekrety SMTP/Webhooks nie wracają jawnie do klienta.
- Każda krytyczna zmiana musi być autoryzowana i audytowana.

## Defensive rules
- Nie wolno usunąć ostatniego super_admina.
- Nie wolno wyłączyć wszystkich metod logowania.
- Nie wolno dopuścić do utraty krytycznego dostępu bez ostrzeżenia i blokad backendowych.
