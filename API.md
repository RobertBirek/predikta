## Cel dokumentu
Opisać kontrakty logiczne i katalog operacji backendowych dla Core Admin Panel.

## Zasada ogólna
Operacje uprzywilejowane nie mogą być oparte wyłącznie na kliencie. Do działań krytycznych używamy Edge Functions, RPC lub bezpiecznych operacji backendowych.

## Standard kontraktu
Każda operacja uprzywilejowana powinna definiować:
- input,
- output,
- required permission,
- audit required,
- possible errors.

## Katalog operacji

### 1. Auth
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

Błędy:
- invalid_credentials
- account_suspended
- account_deleted
- email_not_verified
- mfa_required

### 2. Self-service profile
Zakres:
- get own profile
- update own profile
- update avatar
- update preferred theme

Input:
- pola profilu dozwolone dla usera

Output:
- zaktualizowany profil bez wrażliwych danych

Permission:
- self-service

Audit:
- zalecane dla wybranych zmian, obowiązkowe dla bezpieczeństwa konta

### 3. Edge Function `admin-users`
Cel:
bezpieczne operacje administracyjne na użytkownikach.

#### 3.1 listUsers
Input:
- page
- pageSize
- search
- filters
- sort

Output:
- lista użytkowników
- total
- page metadata

Required permission:
- `users.read`

Audit:
- nieobowiązkowe dla zwykłego odczytu listy, opcjonalne dla eksportu

#### 3.2 createUser
Input:
- email
- first_name
- last_name
- status
- initial roles
- initial groups

Output:
- user id
- basic user summary

Required permission:
- `users.create`

Audit:
- obowiązkowe

Possible errors:
- validation_error
- email_already_exists
- forbidden

#### 3.3 updateUser
Input:
- user id
- editable profile/admin fields

Output:
- updated user summary

Required permission:
- `users.update`

Audit:
- obowiązkowe

#### 3.4 changeUserStatus
Input:
- user id
- new status
- optional reason

Output:
- updated status

Required permission:
- `users.status.update`

Audit:
- obowiązkowe

Possible errors:
- invalid_state_transition
- forbidden

#### 3.5 assignUserRoles
Input:
- user id
- role list

Output:
- updated roles

Required permission:
- `users.roles.update`

Audit:
- obowiązkowe

Possible errors:
- critical_safety_rule_blocked

#### 3.6 assignUserGroups
Input:
- user id
- group ids

Output:
- updated groups

Required permission:
- `users.groups.update`

Audit:
- obowiązkowe

#### 3.7 softDeleteUser
Input:
- user id

Output:
- status deleted + deleted_at

Required permission:
- `users.delete`

Audit:
- obowiązkowe

## Katalog Edge Functions / RPC

### Edge Functions
- `admin-users`
- `dispatch-webhook`
- `smtp-test-connection`
- `smtp-update-settings` lub równoważna operacja backendowa
- `settings-safe-update` dla krytycznych ustawień, jeśli potrzebne

### RPC / SQL helpers
- `has_role()`
- `has_permission()`
- `is_admin()`
- `check_user_active()`

## Standardy błędów
Każda warstwa powinna używać czytelnych kodów:
- forbidden
- unauthorized
- validation_error
- resource_not_found
- invalid_state_transition
- masked_secret
- critical_safety_rule_blocked
- feature_disabled
- provider_not_available
- maintenance_mode_active

## Standardy zdarzeń audit / webhook
Przykłady:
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

## Zasady projektowe API
- nie zwracaj sekretów,
- waliduj input na backendzie,
- nie polegaj wyłącznie na kontroli w UI,
- typuj request/response,
- loguj krytyczne działania,
- utrzymuj spójne nazewnictwo eventów i błędów.
