# SKILLS.md

## Cel dokumentu

Zdefiniować praktycznie potrzebne kompetencje i obszary wykonawcze dla projektu Predikta.

## Kontekst

Projekt Predikta — platforma analityczno-statystyczna z modułami domenowymi, startująca od `domains/draws`.
AdminCore foundation zapewnia auth, RBAC, audit, settings i deploy.

## Dobór skills

### 1. React + TypeScript

Status: krytyczny dla MVP

Po co:

- budowa aplikacji frontendowej,
- typowanie domeny, formularzy i kontraktów,
- ograniczenie błędów przy rozbudowie.

Gdzie używany:

- wszystkie widoki,
- reusable components,
- hooki, DTO, guards, feature modules.

### 2. React Router + Route Guards

Status: krytyczny dla MVP

Po co:

- rozdział stref public/user/admin,
- kontrola dostępu,
- maintenance mode,
- onboarding redirects.

Gdzie używany:

- routing całej aplikacji,
- metadata tras,
- breadcrumbs,
- permission-aware navigation.

### 3. Tailwind CSS + shadcn/ui

Status: krytyczny dla MVP

Po co:

- szybka budowa spójnego panelu,
- reusable UI,
- theming przez tokens,
- standaryzacja formularzy, tabel i dialogów.

Gdzie używany:

- komponenty współdzielone,
- layouty,
- wszystkie widoki user/admin.

### 4. TanStack Query

Status: krytyczny dla MVP

Po co:

- cache,
- invalidation,
- lepsza obsługa loading/error states,
- spójne data fetching.

Gdzie używany:

- listy użytkowników,
- settings,
- audit log,
- powiadomienia,
- dashboardy.

### 5. react-hook-form + zod

Status: krytyczny dla MVP

Po co:

- typowane formularze,
- walidacja danych wejściowych,
- mniej błędów w settings i akcjach administracyjnych.

Gdzie używany:

- auth,
- profile,
- branding,
- SMTP,
- registration settings,
- auth providers,
- webhooks.

### 6. Supabase Auth / DB / RLS / Storage

Status: krytyczny dla MVP

Po co:

- autentykacja,
- baza danych,
- storage avatarów i assetów,
- egzekwowanie dostępu do danych.

Gdzie używany:

- auth flow,
- profiles,
- notifications,
- audit logs,
- settings,
- asset uploads.

### 7. Edge Functions / RPC

Status: krytyczny dla MVP

Po co:

- bezpieczne wykonanie operacji uprzywilejowanych,
- ukrycie sekretów,
- service role operations,
- test dispatch webhooków,
- test SMTP.

Gdzie używany:

- admin-users,
- dispatch-webhook,
- update/test SMTP,
- krytyczne ustawienia,
- operacje na rolach i permissions.

### 8. Modelowanie danych i RBAC

Status: krytyczny dla MVP

Po co:

- poprawny model ról i permissionów,
- bezpieczne access rules,
- gotowość do przyszłej rozbudowy.

Gdzie używany:

- user_roles,
- permissions,
- role_permissions,
- groups,
- settings access,
- admin modules.

### 9. UX flow dla admin paneli

Status: krytyczny dla MVP

Po co:

- przewidywalne flow operatora,
- minimalizacja błędów administracyjnych,
- dobra czytelność i onboarding operatora.

Gdzie używany:

- users,
- groups,
- roles,
- settings,
- audit log,
- command menu,
- potwierdzenia działań.

### 10. API design i kontrakty operacyjne

Status: krytyczny dla MVP

Po co:

- jasne rozdzielenie tego, co robi klient i backend,
- łatwa iteracja,
- mniejsza liczba niespójności.

Gdzie używany:

- admin operations,
- settings,
- webhooki,
- integration actions.

### 11. Bezpieczeństwo aplikacji

Status: krytyczny dla MVP

Po co:

- ochrona sekretów,
- blokady krytycznych stanów,
- ochrona dostępu,
- bezpieczne custom settings.

Gdzie używany:

- auth,
- role/permissions,
- SMTP,
- webhooki,
- maintenance mode,
- custom CSS.

### 12. Testowanie flow i edge case’ów

Status: krytyczny dla MVP

Po co:

- sprawdzenie regresji,
- walidacja rules i permissions,
- odporność na błędy konfiguracji.

Gdzie używany:

- auth,
- users,
- roles,
- settings,
- webhooki,
- audit flows.

### 13. Deployment / migrations / seeds

Status: krytyczny dla MVP

Po co:

- powtarzalne uruchamianie środowisk,
- bootstrap ról i permissions,
- bezpieczne wdrożenia.

Gdzie używany:

- local/staging/production,
- migrations,
- seed data,
- initial super_admin.

### 14. Webhook design

Status: wspierający, ale ważny w MVP

Po co:

- integracje outbound,
- obserwowalność zdarzeń,
- operacje systemowe.

Gdzie używany:

- webhooks,
- webhook_logs,
- dispatch-webhook.

### 15. SMTP / Email delivery

Status: wspierający, ale ważny w MVP

Po co:

- komunikacja mailowa,
- testowanie konfiguracji,
- system email templates.

Gdzie używany:

- smtp_settings,
- email_templates,
- test connection.

### 16. Billing i subskrypcje

Status: krytyczny dla MVP

Po co:

- Stripe + BuyMeACoffee webhooki, platnosci, uprawnienia (zaimplementowane w 0.1.0-alpha).

Gdzie używany:

- payment_providers,
- subscription plans,
- billing webhooks.

## Skills na później

### Multi-tenant architecture

Status: po MVP

Po co:

- workspace isolation,
- przyszłe organizacje/tenants.

### Feature flags

Status: po MVP

Po co:

- bezpieczne wdrażanie modułów,
- aktywacja funkcji per środowisko lub tenant.

### Observability / monitoring / alerting

Status: po MVP

Po co:

- pełniejsza diagnostyka produkcyjna,
- alerty na awarie webhooków i auth.

### Enterprise SSO

Status: po MVP

Po co:

- wdrożenia korporacyjne.

## Zasady użycia skills

- Wybieramy tylko skills realnie potrzebne do etapu projektu.
- Każdy skill musi mieć przypisane konkretne zastosowanie.
- Przy prostszych iteracjach nie rozbudowujemy stosu bez potrzeby.
- Przy decyzjach architektonicznych priorytet mają bezpieczeństwo, rozszerzalność i spójność.

## Standard pracy

Każda większa implementacja powinna odpowiadać na pytania:

- jaki problem rozwiązuje,
- jakie encje i role dotyczy,
- jakie permissiony są potrzebne,
- czy wymaga backend action,
- czy wymaga audit log,
- czy wymaga reusable componentów,
- czy wnosi ryzyko bezpieczeństwa.
