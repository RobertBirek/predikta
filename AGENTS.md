# AGENTS.md

## Cel dokumentu
Ten dokument definiuje role operacyjne, odpowiedzialności i zasady współpracy przy rozwijaniu projektu Core Admin Panel.

## Kontekst projektu
Core Admin Panel jest platformowym rdzeniem administracyjnym dla przyszłych aplikacji SaaS. Nie traktujemy go jako jednorazowego panelu, ale jako bazę rozwojową zawierającą wspólne moduły administracyjne, bezpieczeństwo, ustawienia systemowe i infrastrukturę UI.

## Zasady pracy
- Każda zmiana musi wspierać cel projektu jako platformowego startera.
- Krytyczne operacje nie mogą opierać się wyłącznie na kliencie.
- Każda zmiana dotycząca auth, permissions, statusów użytkownika, SMTP, webhooków i maintenance mode wymaga szczególnej ostrożności.
- UI ma być spójne i polskojęzyczne.
- Każda akcja administracyjna powinna być odtwarzalna przez audit log.
