# Core Admin Panel — Project Knowledge dla Lovable

## Status infrastruktury

Aplikacja działa jako self-hosted core administracyjny na VPS.

Supabase jest self-hosted w Docker Compose i jest faktycznym backendem aplikacji.

Nie używamy Supabase Cloud dostarczanego przez Lovable jako źródła danych aplikacji.

Lovable nie może zakładać, że backendem jest projekt Supabase utworzony automatycznie przez Lovable.

## Rola Lovable

Lovable odpowiada za:

- produkt,
- UX,
- UI,
- ekrany,
- layout,
- routing,
- sidebar,
- breadcrumbs,
- design system,
- flow użytkownika,
- teksty i komunikaty UI,
- confirm dialogi dla akcji krytycznych,
- loading / empty / error states.

Lovable nie odpowiada za:

- self-hosted Supabase Docker Compose,
- runtime config,
- service role key,
- Edge Functions,
- RLS,
- migracje DB,
- backup / restore engine,
- migration engine,
- sekrety,
- deployment na VPS,
- niskopoziomową logikę backendową.

## Źródła prawdy

Dla Lovable obowiązują:

- PRD.md — cel produktu i zakres funkcjonalny,
- UX_UI_GUIDELINES.md — standard UI/UX,
- AGENTS.md — granice odpowiedzialności,
- DB_SCHEMA.md — faktyczny stan bazy danych,
- API.md — kontrakty backendowe,
- SECURITY.md — reguły bezpieczeństwa,
- DEPLOYMENT.md — faktyczna architektura self-hosted.

Jeżeli DB_SCHEMA.md różni się od DOMAIN_MODEL.md, Lovable ma traktować DB_SCHEMA.md jako faktyczny stan obecny, a DOMAIN_MODEL.md jako model docelowy/backlog.

## Supabase

Frontend może korzystać tylko z publicznych danych Supabase:

- VITE_SUPABASE_URL,
- publiczny anon/publishable key,
- publiczne endpointy API zgodne z API.md.

Frontend nie może używać:

- service_role_key,
- sekretów OAuth,
- sekretów SMTP,
- webhook secret,
- runtime connection secret,
- danych Vault.

## Runtime Bootstrap

Aplikacja musi obsługiwać:

- brak aktywnej konfiguracji DB,
- błędną konfigurację DB,
- niezgodność wersji schematu,
- setup wizard,
- attach existing self-hosted Supabase,
- fresh init,
- restore init.

Lovable projektuje UX tego flow, ale nie implementuje backendu bootstrap.

## Backup / Restore / Migration

Lovable projektuje ekrany i flow:

- backup center,
- lista backupów,
- szczegóły backupu,
- restore flow,
- migration manager,
- statusy migration jobs,
- confirm dialogi i ostrzeżenia.

Lovable nie implementuje:

- pg_dump,
- restore DB,
- storage sync,
- cutover,
- rollback,
- szyfrowania sekretów,
- backend permission checks.

## Zasady UI

Nie zmieniaj bez jawnej prośby:

- obecnego layoutu,
- sidebara,
- breadcrumbs,
- routingu,
- nazw widoków,
- kolejności sekcji settings,
- design systemu,
- typografii,
- kolorystyki,
- głównego flow użytkownika.

Zmiany wprowadzaj lokalnie i komponentowo.

## Zasada dla danych

Jeżeli brakuje danych lub hooków:

- nie twórz nowego backendu w Lovable,
- nie zakładaj Supabase Cloud Lovable,
- dodaj czytelny TODO dla Codex/Claude Code,
- oprzyj UI na istniejącym API.md,
- jeżeli API nie istnieje, opisz wymagany kontrakt jako propozycję.

## Bezpieczeństwo

Dla akcji krytycznych Lovable musi projektować:

- confirm dialog,
- opis skutków,
- informację czy akcja jest odwracalna,
- loading state,
- success/error feedback,
- ostrzeżenie przy destrukcyjnych akcjach.

Dotyczy szczególnie:

- zmiany providerów auth,
- MFA/TOTP,
- Google OAuth,
- SMTP,
- maintenance mode,
- backup restore,
- DB migration cutover,
- zmiany ról i permissions,
- usunięcia/dezaktywacji użytkownika.
