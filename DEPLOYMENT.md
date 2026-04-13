## Cel dokumentu
Opisać sposób wdrożenia Core Admin Panel jako stabilnego fundamentu dla kolejnych aplikacji.

## Środowiska
Minimalne środowiska:
- local
- staging / preview
- production

## Wymagane komponenty
- frontend aplikacji,
- projekt Supabase / Lovable Cloud,
- database migrations,
- storage buckets,
- edge functions,
- auth providers,
- secrets i environment variables.

## Kolejność wdrożenia

### 1. Infrastruktura backendowa
- utworzyć projekt backendowy,
- skonfigurować auth,
- skonfigurować storage buckets,
- wdrożyć schemat bazy,
- wdrożyć RLS,
- wdrożyć SQL helpers / RPC,
- wdrożyć edge functions.

### 2. Migracje i seedy
- uruchomić migracje,
- dodać role startowe,
- dodać permissions,
- dodać role_permissions,
- dodać webhook_events,
- dodać email_templates,
- dodać bazowe branding settings,
- dodać bazowe system_modules.

### 3. Bootstrap administratora
- utworzyć początkowego super_admina,
- przypisać odpowiednie role,
- zweryfikować dostęp do panelu admina.

### 6. Smoke tests po wdrożeniu
- login,
- register,
- onboarding,
- admin access,
- users CRUD,
- role update,
- maintenance mode,
- webhook test dispatch,
- SMTP test connection.

## Dodatkowe wymagania infrastrukturalne

### Runtime Control Plane
Do obsługi setup wizard, backupów i migracji wymagane są:
- serwerowy runtime config,
- persistent volume na backupy,
- backend/worker do operacji dump/restore,
- endpointy operacyjne `/api/bootstrap/*`, `/api/backups/*`, `/api/migrations/*`.

### Persistent storage
Minimalnie:
- katalog na backupy,
- katalog tymczasowy na restore/migration jobs,
- rotacja i monitoring miejsca.

### Operacyjny rollout
Przed włączeniem funkcji backup/restore:
- przetestować create backup,
- przetestować restore do testowej bazy,
- przetestować listę backupów w setup wizard,
- przetestować zgodność app_version i db_schema_version.

### Migracja do self-hosted
Dodatkowo należy osobno zaplanować:
- storage objects,
- edge functions,
- auth provider settings,
- SMTP / env config,
- redirect URLs dla OAuth.
