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
