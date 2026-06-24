<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_SECRET_ROTATION_RUNBOOK.md

## Cel

Bezpieczna, powtarzalna rotacja sekretów instancji AdminCore po incydencie, zmianie środowiska albo okresowo.

## Kiedy wykonać

- wykryto realne sekrety w pliku lokalnym / logach / artefaktach,
- zmieniono operatora VPS lub dostęp do hosta,
- po odtworzeniu środowiska z backupu,
- cyklicznie (minimum kwartalnie dla kluczy krytycznych).

## Zakres krytyczny (P0)

Rotuj zawsze razem:

- `JWT_SECRET`
- `ANON_KEY`
- `SERVICE_ROLE_KEY`
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`
- `BACKUP_SIGNING_KEY`
- `BOOTSTRAP_SETUP_TOKEN`
- `POSTGRES_PASSWORD`
- `POSTGRES_PASSWORD_URI` (pochodna URL-encoded)
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `BUYMEACOFFEE_WEBHOOK_SECRET`
- `LOGFLARE_PUBLIC_ACCESS_TOKEN`
- `LOGFLARE_PRIVATE_ACCESS_TOKEN`
- `DASHBOARD_PASSWORD`

OAuth / SMTP rotuj wg użycia:

- `GOTRUE_EXTERNAL_GOOGLE_SECRET`
- `SMTP_PASS`

## Procedura

1. **Okno serwisowe**
   - powiadom operatorów o krótkim oknie zmian,
   - ogranicz równoległe deploye i migracje.
2. **Nowy plik env**
   - `cp deploy/.env.example deploy/.env`
   - `./deploy/scripts/generate-secrets.sh`
   - upewnij się, że `POSTGRES_PASSWORD_URI` odpowiada aktualnemu `POSTGRES_PASSWORD`
   - uzupełnij sekrety zewnętrzne (`Stripe`, `Google OAuth`, `SMTP`) z menedżera sekretów.
3. **Restart stacka**
   - `docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build`
4. **Migracje i smoke**
   - `deploy/scripts/apply-migrations.sh`
   - `deploy/scripts/smoke-test.sh`
5. **Weryfikacja funkcjonalna**
   - login/admin,
   - webhook Stripe/BMC,
   - backup create + preflight restore,
   - endpoint `/api/bootstrap/status`.
6. **Unieważnienie starych sekretów**
   - usuń stare webhook secrety po stronie providerów,
   - unieważnij stare tokeny operatorskie,
   - usuń stare kopie `.env` i tymczasowe notatki.

## Uwaga o pgsodium

- `pgsodium_root.key` nie rotuj rutynowo.
- Utrata lub niezgodność klucza oznacza brak możliwości odszyfrowania sekretów Vault.
- Backup/restore powinien zawsze przenosić `pgsodium_root.key` razem z danymi runtime.

## Checklist po rotacji

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run build`
- health endpointy `admincore-web`, `admincore-api`, Supabase gateway,
- brak realnych sekretów w repo/workspace/logach CI.
