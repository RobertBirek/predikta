# DB_SCHEMA.md

## Założenia
- `profiles.id` odpowiada `auth.users.id`.
- RLS jest domyślnie włączone.
- Soft-delete użytkownika przez `profiles.deleted_at`.

## Referencja
Szczegółowy model encji, pól, walidacji, lifecycle i edge-case policy znajduje się w `DOMAIN_MODEL.md`.

## Tabele MVP
- profiles
- user_roles
- permissions
- role_permissions
- groups
- user_groups
- audit_logs
- notifications
- app_settings
- branding_settings
- branding_themes
- auth_providers
- registration_settings
- smtp_settings
- email_templates
- webhook_events
- webhooks
- webhook_logs
- system_modules
- setting_history
