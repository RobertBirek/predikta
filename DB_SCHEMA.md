# DB_SCHEMA.md

## Założenia globalne
- `profiles.id = auth.users.id`
- RLS domyślnie aktywne
- logical delete dla użytkownika
- sekrety nie wracają do klienta
- settings krytyczne zapisują audit i najlepiej historię zmian

## Podział odpowiedzialności
- model domeny i znaczenie encji: uzgodnione produktowo przez Lovable + PRD
- techniczna implementacja tabel, indeksów, RLS i migracji: Codex

## Enumy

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

## Reguły statusów
Legalne przejścia:
- invited -> active
- active -> inactive
- active -> suspended
- inactive -> active
- inactive -> suspended
- suspended -> active
- active -> deleted
- inactive -> deleted
- suspended -> deleted

Każda zmiana statusu:
- wymaga permission check,
- wymaga audit log,
- nie może opierać się tylko na UI.

## profiles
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

Indeksy:
- profiles_account_status_idx
- profiles_last_login_at_idx

RLS:
- user czyta i edytuje tylko swój rekord w dozwolonym zakresie
- admin czyta zgodnie z permissionami
- statusy zmieniane tylko przez backend

## user_roles
- id uuid pk
- user_id uuid not null references profiles(id)
- role app_role not null
- assigned_by uuid references profiles(id)
- assigned_at timestamptz default now() not null
- created_at timestamptz default now() not null

Constraint:
- unique(user_id, role)

## permissions
- id uuid pk
- code text unique not null
- name text not null
- description text
- category text not null
- is_system boolean default true not null
- created_at timestamptz default now() not null

## role_permissions
- id uuid pk
- role app_role not null
- permission_id uuid not null references permissions(id)
- created_at timestamptz default now() not null

Constraint:
- unique(role, permission_id)

## groups
- id uuid pk
- name text not null
- slug text unique not null
- description text
- is_active boolean default true not null
- created_by uuid references profiles(id)
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

## user_groups
- id uuid pk
- user_id uuid not null references profiles(id)
- group_id uuid not null references groups(id)
- assigned_by uuid references profiles(id)
- assigned_at timestamptz default now() not null
- created_at timestamptz default now() not null

Constraint:
- unique(user_id, group_id)

## audit_logs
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

Zasady:
- read-only z perspektywy UI
- brak edycji
- brak delete z UI

## notifications
- id uuid pk
- user_id uuid not null references profiles(id)
- title text not null
- message text not null
- type notification_type not null
- link text
- is_read boolean default false not null
- read_at timestamptz
- created_at timestamptz default now() not null

RLS:
- user czyta tylko własne notifications
- user oznacza jako przeczytane tylko własne

## app_settings
- key text pk
- value_json jsonb
- value_type text not null
- is_public boolean default false not null
- is_sensitive boolean default false not null
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

## branding_settings
- id uuid pk
- company_name text
- product_name text
- support_email text
- primary_color text
- secondary_color text
- accent_color text
- surface_color text
- logo_horizontal_url text
- logo_square_url text
- logo_dark_url text
- favicon_url text
- custom_css text
- active_theme_id uuid references branding_themes(id)
- dark_mode_enabled boolean default true not null
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

Założenie:
- jeden globalny rekord w MVP

## branding_themes
- id uuid pk
- name text not null
- description text
- tokens_json jsonb not null
- is_active boolean default false not null
- is_system boolean default false not null
- created_by uuid references profiles(id)
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

## auth_providers
- provider_code text pk
- is_enabled boolean default true not null
- config_json jsonb
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

Seed startowy:
- email_password
- google_oauth
- mfa_totp

## registration_settings
- id uuid pk
- self_signup_enabled boolean default true not null
- email_verification_required boolean default true not null
- default_role app_role default 'user' not null
- invite_only_mode boolean default false not null
- approved_domains_json jsonb
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

## smtp_settings
- id uuid pk
- host text
- port integer
- username text
- password_secret_ref text
- sender_name text
- sender_email text
- reply_to_email text
- is_enabled boolean default false not null
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

Zasady:
- hasło nie wraca do klienta
- odczyt maskowany
- test connection przez backend

## email_templates
- id uuid pk
- code text unique not null
- name text not null
- subject text not null
- html_body text not null
- is_active boolean default true not null
- updated_by uuid references profiles(id)
- updated_at timestamptz default now() not null

## webhook_events
- code text pk
- name text not null
- description text
- payload_schema_json jsonb
- is_active boolean default true not null

## webhooks
- id uuid pk
- name text not null
- target_url text not null
- secret_ref text
- subscribed_events_json jsonb not null
- is_active boolean default true not null
- timeout_seconds integer default 10 not null
- retry_count integer default 3 not null
- created_by uuid references profiles(id)
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

## webhook_logs
- id uuid pk
- webhook_id uuid not null references webhooks(id)
- event_code text not null references webhook_events(code)
- request_headers_json jsonb
- request_body_json jsonb
- response_status integer
- response_body_excerpt text
- attempt_number integer not null
- duration_ms integer
- is_success boolean
- created_at timestamptz default now() not null

## system_modules
- code text pk
- name text not null
- description text
- route text
- icon text
- is_enabled boolean default true not null
- required_permission text
- sort_order integer default 0 not null
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null

## setting_history
- id uuid pk
- setting_domain text not null
- setting_key text not null
- previous_value_json jsonb
- new_value_json jsonb
- changed_by uuid references profiles(id)
- changed_at timestamptz default now() not null

## Seed data required
- roles startowe
- permissions
- role_permissions
- webhook_events
- email_templates
- system_modules
- branding defaults
- registration defaults
- pierwszy super_admin
