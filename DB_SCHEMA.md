## Cel dokumentu
Opisać docelowy model danych MVP dla Core Admin Panel wraz z relacjami, ograniczeniami, regułami dostępu i kierunkiem migracji.

## Założenia globalne
- `profiles.id` odpowiada `auth.users.id`.
- RLS jest domyślnie aktywne.
- Tabele domenowe mają `created_at` i `updated_at`, jeśli ma to sens biznesowy.
- Dane wrażliwe nie wracają do klienta w jawnej postaci.
- W MVP usunięcie użytkownika jest logical delete, nie hard delete.

## Enumy rekomendowane

### app_role
- super_admin
- admin
- user

### account_status
- active
- inactive
- suspended
- invited
- deleted

### notification_type
- info
- success
- warning
- error

### audit_severity
- info
- warning
- critical

### preferred_theme
- light
- dark
- system

## Reguły statusów użytkownika

### active
- użytkownik może się logować,
- konto działa normalnie.

### inactive
- konto istnieje,
- logowanie może być blokowane lub ograniczone zgodnie z polityką systemu,
- stan przejściowy lub administracyjny.

### suspended
- użytkownik nie powinien uzyskać dostępu do aplikacji,
- stan ustawiany administracyjnie.

### invited
- konto utworzone, ale nieukończone lub oczekujące,
- ograniczony lifecycle przed pełną aktywacją.

### deleted
- konto logicznie usunięte,
- nie powinno pełnić aktywnej roli w systemie,
- ślady w audit log pozostają.

## Legalne przejścia statusów
[Założenie robocze]
- invited -> active
- active -> inactive
- active -> suspended
- inactive -> active
- inactive -> suspended
- suspended -> active
- active -> deleted
- inactive -> deleted
- suspended -> deleted

Nielegalne bez specjalnej logiki:
- deleted -> active
- deleted -> invited

Każda zmiana statusu:
- wymaga permission check,
- wymaga audit log,
- powinna mieć confirm dialog w UI.

## Tabele

### profiles
Cel:
przechowywanie danych profilu użytkownika oraz flag systemowych związanych z kontem.

Pola:
- id uuid pk references auth.users(id)
- first_name text
- last_name text
- avatar_url text
- phone text
- company_name text
- tax_id text
- address_line_1 text
- address_line_2 text
- city text
- postal_code text
- country text
- onboarding_completed boolean default false not null
- preferred_theme text default 'system' not null
- locale text default 'pl' not null
- account_status account_status default 'active' not null
- last_login_at timestamptz
- deleted_at timestamptz
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

### user_roles
Cel: przypisanie ról systemowych do użytkowników.

Pola:
- id uuid pk
- user_id uuid not null references profiles(id)
- role app_role not null
- assigned_by uuid references profiles(id)
- assigned_at timestamptz default now() not null
- created_at timestamptz default now() not null

Constraints:
- unique(user_id, role)

### permissions
Cel: słownik granularnych uprawnień.

Pola:
- id uuid pk
- code text unique not null
- name text not null
- description text
- category text not null
- is_system boolean default true not null
- created_at timestamptz default now() not null

### role_permissions
Cel: mapowanie rola -> permission.

Pola:
- id uuid pk
- role app_role not null
- permission_id uuid not null references permissions(id)
- created_at timestamptz default now() not null

### groups
Cel: grupowanie użytkowników na potrzeby organizacyjne i przyszłych rozszerzeń.

Pola:
- id uuid pk
- name text not null
- slug text unique not null
- description text
- is_active boolean default true not null
- created_by uuid references profiles(id)
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

### user_groups
Cel: mapowanie użytkownik -> grupa.

Pola:
- id uuid pk
- user_id uuid not null references profiles(id)
- group_id uuid not null references groups(id)
- assigned_by uuid references profiles(id)
- assigned_at timestamptz default now() not null
- created_at timestamptz default now() not null

### audit_logs
Cel: niezmienialny zapis krytycznych działań i zdarzeń administracyjnych.

Pola:
- id uuid pk
- actor_user_id uuid references profiles(id)
- action text not null
- entity_type text not null
- entity_id text
- target_user_id uuid references profiles(id)
- details_json jsonb
- ip_address inet
- user_agent text
- severity audit_severity default 'info' not null
- created_at timestamptz default now() not null

### notifications
Cel: powiadomienia in-app per użytkownik.

Pola:
- id uuid pk
- user_id uuid not null references profiles(id)
- title text not null
- message text not null
- type notification_type not null
- link text
- is_read boolean default false not null
- read_at timestamptz
- created_at timestamptz default now() not null

### app_settings, branding_settings, branding_themes, auth_providers, registration_settings, smtp_settings, email_templates, webhook_events, webhooks, webhook_logs, system_modules, setting_history
Pełnią role konfiguracyjne i integracyjne zgodnie z dokumentami `API.md`, `SECURITY.md`, `PLAN.md` i `PRD.md`.

## Relacje
- profile 1:N user_roles
- role N:M permissions przez role_permissions
- profile N:M groups przez user_groups
- profile 1:N notifications
- profile 1:N audit_logs jako actor
- profile 1:N audit_logs jako target_user
- branding_settings N:1 branding_themes przez active_theme_id
- webhooks 1:N webhook_logs

## RLS policy outline per table
- `profiles`: self read/update (zakres ograniczony), admin read/update z permissionami, statusy tylko backend.
- `user_roles`, `role_permissions`, `permissions`: odczyt admin/super_admin, zapis tylko backend.
- `groups`, `user_groups`: odczyt/zapis admin/super_admin z permissionami.
- `notifications`: read/update tylko właściciel; create backend/admin/system helper.
- `audit_logs`: read tylko uprawnieni admini; write system/backend; update/delete niedozwolone z UI.
- settings i integracje: read/write tylko zgodnie z permissionami; wartości wrażliwe maskowane.

## Seed data required
- role startowe,
- permissions,
- role_permissions,
- default registration settings,
- default branding settings,
- bazowe email templates,
- webhook events,
- system modules,
- początkowy super_admin.

## Kierunek migracji
1. enumy,
2. tabele podstawowe,
3. relacje i indeksy,
4. RLS,
5. SQL helpers,
6. seed data,
7. edge-safe operacje i testy.
