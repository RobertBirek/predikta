# Plan: Synchronizacja motywu user (DB ↔ UI)

## Cel
Zsynchronizować `profiles.theme_preference` z `ThemeContext` i `ThemeSwitcher`, aby wybór motywu był persystowany w DB i działał między urządzeniami.

## Zmiany

### 1. Nowy hook `src/hooks/useThemeSync.ts`
- Czyta `profile.theme_preference` przez `useProfile()`
- Pobiera `setTheme` z `useTheme()`
- Po załadowaniu profilu (jednorazowo per sesja) ustawia motyw z DB jeśli różny od bieżącego
- Flaga `useRef` zapobiega zapętleniu (sync tylko raz po loginie)

### 2. `src/components/ThemeSwitcher.tsx`
- Importuje `useProfile` i `useAuth`
- W handlerach zmiany motywu wywołuje `setTheme(t)` + jeśli user zalogowany i `profile` istnieje, wywołuje `updateProfile({ theme_preference: t })`
- Cicha synchronizacja (bez toast)

### 3. `src/layouts/UserLayout.tsx` i `src/layouts/AdminLayout.tsx`
- Wywołanie `useThemeSync()` na poziomie layoutu (raz per zalogowany kontekst)

### 4. `src/pages/ProfilePage.tsx`
- Bez zmian funkcjonalnych — istniejący `handleThemeChange` już aktualizuje DB i wywołuje `setTheme`
- Po wprowadzeniu sync hook, zmiana z profilu propaguje się do header switcher dzięki refetch z `useProfile`

## Bez zmian
- `ThemeContext` (chroniony obszar UI; pozostaje localStorage-first dla wylogowanych)
- `BrandingContext`
- Layout, routing, design system
- RLS i schema DB (`profiles.theme_preference` już istnieje)

## Definition of Done
- Zmiana motywu w header zapisuje się do DB
- Po zalogowaniu na innym urządzeniu motyw z DB jest stosowany
- Zmiana w `/profile` propaguje się do header bez przeładowania strony
- Wylogowany użytkownik nadal może używać switcher (tylko localStorage)
