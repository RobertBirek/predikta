# API.md

## Cel
Zdefiniować kontrakty backendowe i operacje krytyczne dla Core Admin Panel.

## Zasady dostępu

### admincore-api (backend Node.js)
Operacje `bootstrap`, `backups` i `migrations` są realizowane wyłącznie przez admincore-api — backend Node.js działający w Docker Compose po stronie serwera.

- Frontend nie wykonuje operacji wymagających `service_role_key`.
- UI korzysta z odpowiedzi już przetworzonych przez backend — bez surowych sekretów, kluczy ani poświadczeń.
- Lovable nie tworzy alternatywnych endpointów — projektuje UI pod istniejące kontrakty z tego pliku.
- Jeśli wymagany endpoint nie istnieje, Lovable opisuje wymagany kontrakt jako propozycję (TODO dla Codex).

## Zasada ogólna
Operacje uprzywilejowane nie mogą być wykonywane wyłącznie z klienta. Dla działań krytycznych używamy Edge Functions, RPC lub innych bezpiecznych operacji backendowych.

## Podział ról
- Lovable definiuje produktowy sens ekranów i akcji.
- Codex definiuje i implementuje kontrakty techniczne, walidacje, permission checks i audit.

## Standard dla każdej operacji
Każda operacja powinna określać:
- input
- output
- required permission
- audit required
- possible errors

## Auth
Źródło:
- Supabase Auth

Zakres:
- login
- register
- forgot password
- reset password
- logout
- Google OAuth
- MFA/TOTP

## Self-service profile
Operacje:
- getOwnProfile
- updateOwnProfile
- updateAvatar
- updatePreferredTheme

## Edge Function: admin-users
Operacje:
- listUsers
- createUser
- updateUser
- changeUserStatus
- assignUserRoles
- assignUserGroups
- softDeleteUser

Required permissions:
- users.read
- users.create
- users.update
- users.status.update
- users.roles.update
- users.groups.update
- users.delete

Każda zmiana:
- backend validation
- audit required

## Roles i Permissions
Operacje:
- listPermissions
- listRolePermissions
- updateRolePermissions
- listUserRoles
- updateUserRoles

Zasady:
- blokada self-lockout
- blokada utraty ostatniego super_admina
- audit required

## Groups
Operacje:
- listGroups
- createGroup
- updateGroup
- deactivateGroup
- assignUsersToGroup

## Notifications
Operacje:
- listCurrentUserNotifications
- markAsRead
- markAllAsRead

## Audit
Operacje:
- listAuditLogs
- filterAuditLogs
- readAuditDetails

Zasada:
- audit log read-only z UI

## Branding
Operacje:
- getBrandingSettings
- updateBrandingSettings
- listThemes
- createTheme
- updateTheme
- activateTheme
- deleteTheme

## SMTP
Operacje:
- getMaskedSmtpSettings
- updateSmtpSettings
- testSmtpConnection

Zasady:
- sekrety nie wracają do klienta
- audit required
- odczyt maskowany

## Email Templates
Operacje:
- listTemplates
- getTemplate
- updateTemplate
- previewTemplate

## Auth Providers
Operacje:
- listProviders
- updateProvider
- toggleProvider
- updateMfaPolicy

Zasady:
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania
- audit required

## Registration Settings
Operacje:
- getRegistrationSettings
- updateRegistrationSettings

## Maintenance
Operacje:
- getMaintenanceState
- toggleMaintenanceMode

Zasady:
- admin bypass
- audit required
- wpływ natychmiastowy

## Edge Function: dispatch-webhook
Operacje:
- systemDispatch
- testDispatch

Zasady:
- HMAC signing (sekret pobierany z `vault.secrets` po `webhooks.secret_ref` — UUID wpisu vault)
- timeout konfigurowalny per webhook (`webhooks.timeout_seconds`, 1-30s)
- retry konfigurowalne per webhook (`webhooks.retry_count`, 0-10) z exponential backoff
- logging do `webhook_logs` (kolumny `event`, `payload`, `response_body`, `attempt_number`, `success`)
- brak ujawnienia sekretów (kolumna `secret_ref` zamiast plaintextu — kontrakt po Phase 2 C-07)

## Standardy błędów
- forbidden
- unauthorized
- validation_error
- resource_not_found
- invalid_state_transition
- masked_secret
- critical_safety_rule_blocked
- maintenance_mode_active
- provider_not_available

## Standardy eventów
- user.created
- user.updated
- user.status_changed
- user.deleted
- role.permissions_updated
- group.created
- group.updated
- branding.updated
- settings.smtp_updated
- settings.auth_provider_updated
- settings.registration_updated
- settings.maintenance_toggled
- webhook.test_dispatched

## Runtime Bootstrap API

`GET /api/bootstrap/status` jest także rekomendowanym endpointem healthcheck dla kontenera `admincore-api` w stacku Docker Compose.

### GET /api/bootstrap/status
Cel:
sprawdzić, czy aplikacja ma poprawną aktywną konfigurację DB.

Response:
- `status`: `ready | needs_setup | invalid_config | incompatible_version`
- `checks`:
  - `config_present`
  - `api_ok`
  - `db_ok`
  - `schema_version`
  - `min_schema_version`
  - `schema_compatible`
  - `issues[]` (`code`, `message`)
- `active_connection`:
  - `supabase_url`
  - `anon_key` (publishable key)
  - `service_role_key_masked`
  - `initialized_at`
  - `initialization_mode`

### POST /api/bootstrap/test-connection
Cel:
przetestować dane połączenia podane w wizardzie.

Input:
- supabase_url
- anon_key
- service_role_key

Output:
- success
- api_ok
- db_ok
- schema_version
- min_schema_version
- schema_compatible
- issues[]

### POST /api/bootstrap/initialize
Cel:
zainicjalizować runtime połączenie i dane aplikacji.

Input:
- mode
- connection.supabase_url
- connection.anon_key
- connection.service_role_key
- company_name (opcjonalnie)
- admin_user_id (opcjonalnie)
- backup_data (wymagane dla `restore_backup`)

Tryby:
- seed_default
- restore_backup
- attach_existing

Output:
- success
- status
- message
- issues[]

## Backup API

### POST /api/backups/create
### GET /api/backups
### GET /api/backups/:id
### DELETE /api/backups/:id
### POST /api/backups/:id/restore
### POST /api/backups/:id/set-default
### GET /api/backups/:id/download

## Migration API

### GET /api/migrations/profiles
### POST /api/migrations/profiles/test
### POST /api/migrations/start
### GET /api/migrations/jobs
### GET /api/migrations/jobs/:id
### POST /api/migrations/jobs/:id/cutover

## Zasady
- wszystkie operacje backup/restore/migration wymagają `super_admin`,
- wszystkie są auditowane,
- restore i migration muszą mieć preflight,
- sekrety nigdy nie wracają do klienta.

---

## AI Providers (Edge Function `ai-providers`)

Endpoint: `supabase.functions.invoke('ai-providers', { body: { action, ... } })`

Wszystkie akcje wymagają uwierzytelnienia. Uprawnienia sprawdzane przez `has_permission()` per akcja.

| Akcja | Uprawnienie | Audit event |
|---|---|---|
| `list_providers` | `ai.providers.read` | — |
| `get_provider` | `ai.providers.read` | — |
| `create_provider` | `ai.providers.manage` | `ai_provider.created` |
| `update_provider` | `ai.providers.manage` | `ai_provider.updated` / `.enabled` / `.disabled` |
| `rotate_secret` | `ai.providers.manage` | `ai_provider.secret_rotated` |
| `delete_provider` | `ai.providers.delete` | `ai_provider.deleted` |
| `test_connection` | `ai.providers.test` | `ai_provider.connection_tested` |
| `sync_models` | `ai.providers.sync` | `ai_provider.models_synced` |
| `sync_pricing` | `ai.providers.sync` | `ai_provider.pricing_synced` |
| `sync_fx_rates` | `ai.providers.sync` | `fx_rates.synced` |

### Zasady
- API key nigdy nie wraca do klienta — przechowywany w Vault, zwracany tylko przez `get_ai_provider_api_key_for_runtime()` (service_role)
- Wszystkie zapisy (`create`, `rotate_secret`, `delete`) idą przez Edge Function (service_role client)
- Odczyty listy i szczegółów używają widoku `ai_providers_safe` (brak `secret_ref`, jest `has_secret boolean`)
- Szczegóły auditowe redagują klucze `api_key`, `secret`, `password`, `token`
- Sync job failure nie zmienia statusu providera na `sync_failed` dla nieobsługiwanych operacji (np. brak pricing API)
- `sync_fx_rates` używa NBP API; na błąd zewnętrzny zwraca `{success: false, error_code: 'nbp_unavailable'}` — nie rzuca wyjątku
