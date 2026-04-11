# API.md

## Zasada
Operacje uprzywilejowane muszą być realizowane przez Edge Functions / RPC.

## Krytyczne endpointy
- `admin-users` (zarządzanie użytkownikami)
- `dispatch-webhook` (wysyłka webhooków)
- settings: SMTP/auth providers/maintenance (backend-only write)
- role & permission updates (audit + blokady krytyczne)

## Standard
Każdy endpoint uprzywilejowany: input validation + permission check + audit log + redakcja sekretów.
