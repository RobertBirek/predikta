## Cel

Dopracować UX strony `/admin/settings/auth` tak, aby:
- struktura nie była hardcoded pod jednego providera (Google),
- każda metoda logowania (Email/password, Google OAuth, MFA, przyszli providerzy) miała czytelną, jednolitą kartę ze statusem, opisem i akcjami,
- akcje krytyczne miały spójne ostrzeżenia i confirm dialogi,
- przygotować generyczny wzorzec listy providerów pod kolejne integracje (Apple, Microsoft, Generic OIDC, Keycloak — jako „wkrótce / wymaga konfiguracji").

Zakres ograniczony do `src/pages/admin/settings/AuthSettingsPage.tsx` i nowych komponentów lokalnych w `src/pages/admin/settings/auth/`. Bez zmian layoutu, sidebara, routingu, design systemu i backendu.

## Co jest nie tak dziś

- Wszystkie providery (włącznie z `email/password`) renderowane są tą samą pętlą — email dostaje switch jak OAuth i ten sam wzorzec, mimo że jego konfiguracja jest inna.
- Blok OAuth (callback URL, env, status konfiguracji) jest wpisany w pętlę i pokazuje się dla każdego providera typu `oauth` w identycznej formie — brak miejsca na różnice (Google vs. przyszły OIDC).
- Sekcja MFA nie pokazuje wyraźnego „statusu polityki" (Wyłączone / Opcjonalne / Wymagane dla adminów / Wymagane dla wszystkich) — tylko 3 switche.
- Brak slotu „Wkrótce" / „Inni providerzy" — czyli nie ma generycznego wzorca, na którym da się dokleić kolejne integracje.
- Brak wzmianki o admin reset MFA (funkcja istnieje w `admin-users`, ale nie jest tu zalinkowana).
- `Button` używany w pliku nie jest zaimportowany (sic, linijka 228) — drobny bug do naprawienia przy okazji UX.

## Nowa struktura ekranu

```text
PageHeader (bez zmian — dziedziczone z AdminSettingsLayout)

┌─ Sekcja: Metody logowania ────────────────────────────────┐
│ Ostrzeżenie globalne (jeśli ≤1 aktywna metoda)            │
│                                                            │
│ ┌─ Karta: Email / hasło ──────────────────────────────┐   │
│ │ Ikona + nazwa + StatusBadge(Aktywna/Wyłączona)      │   │
│ │ Krótki opis (PL)                                    │   │
│ │ Switch (z confirm przy wyłączaniu)                  │   │
│ └─────────────────────────────────────────────────────┘   │
│                                                            │
│ ┌─ Karta: Google OAuth ───────────────────────────────┐   │
│ │ Ikona + nazwa + StatusBadge                          │   │
│ │ Sub-badge konfiguracji: Skonfigurowany / Wymaga env  │   │
│ │ Pole „URL callback" z przyciskiem Kopiuj             │   │
│ │ Helper: w self-hosted Supabase sekrety ustawiane są  │   │
│ │   przez zmienne GoTrue (GOTRUE_EXTERNAL_GOOGLE_*)    │   │
│ │ Link „Jak skonfigurować?" (rozwijany Collapsible)    │   │
│ │ Switch (confirm przy wyłączaniu)                     │   │
│ └─────────────────────────────────────────────────────┘   │
│                                                            │
│ ┌─ Sekcja: Inni dostawcy (wkrótce) ───────────────────┐   │
│ │ Lista placeholderów: Apple, Microsoft, GitHub,       │   │
│ │ Generic OIDC / Keycloak                              │   │
│ │ Każdy: nazwa, typ, StatusBadge „Wkrótce",            │   │
│ │ krótki opis, disabled action „Skonfiguruj"           │   │
│ └─────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘

┌─ Sekcja: Uwierzytelnianie dwuskładnikowe (MFA / TOTP) ────┐
│ Górny pasek statusu polityki:                              │
│   StatusBadge: Wyłączone / Opcjonalne /                    │
│   Wymagane dla adminów / Wymagane dla wszystkich           │
│                                                            │
│ Switch 1: Udostępnij MFA użytkownikom                      │
│ Switch 2: Wymuś MFA dla administratorów (disabled jeśli #1)│
│ Switch 3: Wymuś MFA dla wszystkich (disabled jeśli #1)     │
│                                                            │
│ Info-box: kto może wyłączyć MFA u siebie + link do         │
│   /admin/users (admin reset MFA per użytkownik)            │
│ Ostrzeżenie (amber) — bez zmian treściowych                │
└────────────────────────────────────────────────────────────┘

SettingsHistoryList × 2 (bez zmian)
```

## Nowe / zmienione pliki

- `src/pages/admin/settings/AuthSettingsPage.tsx` — refactor renderu na sekcje + nowe podkomponenty. Logika danych (fetch, toggle, MFA actions, confirm dialogi, audit przez triggery) zostaje 1:1.
- `src/pages/admin/settings/auth/LoginMethodCard.tsx` *(nowy)* — generyczna karta metody logowania: ikona, tytuł, opis, slot na metadane (callback URL, badge konfiguracji, helper), switch + obsługa `disabled`/`comingSoon`.
- `src/pages/admin/settings/auth/GoogleProviderDetails.tsx` *(nowy)* — szczegóły specyficzne dla Google (callback URL + kopiuj + helper env + Collapsible „Jak skonfigurować"). Pozwala uniknąć dalszego rozrostu pętli.
- `src/pages/admin/settings/auth/ComingSoonProviders.tsx` *(nowy)* — statyczna lista placeholderów (Apple, Microsoft, GitHub, Generic OIDC / Keycloak) z badge „Wkrótce".
- `src/pages/admin/settings/auth/MfaPolicyStatus.tsx` *(nowy)* — wylicza i pokazuje aktualny status polityki MFA jako `StatusBadge`.

Wszystko w istniejących komponentach `SettingsSection`, `ConfirmDialog`, `Switch`, `Badge`, `Button`, ikon Lucide — bez nowych zależności i bez zmian design systemu.

## Flow admina (po zmianach)

1. Admin wchodzi w `/admin/settings/auth` (lokalizacja, breadcrumbs, sidebar bez zmian).
2. Widzi sekcję „Metody logowania" z osobnymi kartami Email/Google i listą „wkrótce".
3. Próba wyłączenia ostatniej aktywnej metody → toast błędu + brak akcji (logika z `validateProviderToggleSafety`, bez zmian).
4. Wyłączenie Email lub Google → `ConfirmDialog` z opisem skutku → po potwierdzeniu update + audit log (trigger) + notyfikacja innych adminów (już istnieje).
5. Sekcja MFA: górny `StatusBadge` informuje o aktualnej polityce; każda zmiana wymuszenia (admins/all) i wyłączenie MFA → `ConfirmDialog` (już istnieje, treści bez zmian).
6. Info-box pod MFA linkuje do listy użytkowników (`/admin/users`), gdzie admin może zresetować MFA konkretnemu kontu (funkcja techniczna już istnieje w `admin-users`).

## Komunikaty i stany

- **Loading**: `LoadingState` (bez zmian).
- **Empty providers**: jeśli `auth_providers_safe` zwróci pustą listę → komunikat „Brak skonfigurowanych dostawców logowania" w sekcji.
- **Error fetch**: dodać prosty `toast.error` przy błędzie odczytu providerów/MFA (dziś po cichu pomijane).
- **Status providerów** (badge):
  - Aktywna / Wyłączona
  - Sub-badge konfiguracji OAuth: Skonfigurowany / Wymaga konfiguracji
- **Status MFA** (badge nad switchami): Wyłączone / Opcjonalne / Wymagane dla adminów / Wymagane dla wszystkich.
- **Helper text** przy Google: „W self-hosted Supabase Client ID i Secret ustawiasz przez zmienne środowiskowe GoTrue (`GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID`, `GOTRUE_EXTERNAL_GOOGLE_SECRET`). Po zmianie zrestartuj kontener `auth`."
- **Sekrety**: nadal nie są wyświetlane — pokazujemy tylko status `is_configured` z widoku `auth_providers_safe`.

## Akcje krytyczne z ConfirmDialog (bez zmian semantyki, tylko treści/UX)

- Wyłączenie Google OAuth
- Wyłączenie Email / hasło
- Wyłączenie MFA (kaskadowo wyłącza wymuszenia)
- Wymuszenie MFA dla adminów / wszystkich
- Próba wyłączenia ostatniej aktywnej metody → blokada + toast z wyjaśnieniem

## Do późniejszej realizacji (Codex / Claude Code)

- Realna weryfikacja `is_configured` po stronie self-hosted GoTrue (dziś flaga w DB) — np. health-check sprawdzający env.
- Endpoint / akcja „Resetuj MFA użytkownika" wyciągnięta jako bezpośredni link/akcja w karcie Google → MFA (obecnie wymaga przejścia do listy użytkowników).
- Faktyczna implementacja providerów oznaczonych „Wkrótce" (Apple/Microsoft/Generic OIDC) — wymaga rozszerzenia `auth_providers`, env GoTrue i route handlerów.
- Drobny bugfix: brakujący import `Button` w obecnym pliku (zostanie naprawiony przy refactorze, ale wart wymienienia).

## Potwierdzenie ograniczeń

- Layout (`AdminSettingsLayout`), sidebar (`AdminSidebar`), breadcrumbs, routing (`route-config.ts`), design system (`index.css`, `tailwind.config.ts`) — **bez zmian**.
- Schemat bazy, RLS, edge functions, triggery audytu — **bez zmian**.
- Logika `validateProviderToggleSafety`, `notifyAdmins`, fetch/update `auth_providers` i `app_settings` — **bez zmian**.
- Zmiany ograniczone do jednego ekranu i nowych, lokalnych komponentów prezentacyjnych.
