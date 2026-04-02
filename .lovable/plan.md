

## Etap 1: Fundament – Autentykacja, Layout i Strefa Użytkownika

### 1. Lovable Cloud + Schemat bazy danych

Włączenie Lovable Cloud i utworzenie początkowych tabel:

- **profiles** – imię, nazwisko, avatar, telefon, adres, dane kontaktowe, dane rozliczeniowe, preferencje (motyw), status konta, soft delete (`deleted_at`)
- **user_roles** – tabela ról użytkowników (enum: `super_admin`, `admin`, `user`), z funkcją `has_role()` (SECURITY DEFINER)
- **groups** + **user_groups** – tabele grup (na przyszłość)
- **app_settings** – tabela na globalne ustawienia aplikacji (klucz-wartość lub JSON)
- **branding_settings** – nazwa aplikacji, opis, kolory primary/secondary, logotypy (ścieżki do Storage)
- RLS policies na wszystkie tabele
- Trigger automatycznie tworzący profil przy rejestracji z domyślną rolą `user`

### 2. Autentykacja

- Strona logowania (email + hasło) – po polsku
- Strona rejestracji
- Strona resetowania hasła + strona ustawiania nowego hasła (`/reset-password`)
- Google OAuth jako dodatkowa metoda logowania
- Kontekst autentykacji (`AuthProvider`) z obsługą sesji
- Protected routes – osobne dla user i admin
- Hook `useUserRole()` do sprawdzania uprawnień

### 3. Layout aplikacji

- **Layout użytkownika**: górny pasek z menu użytkownika (avatar, dropdown z nawigacją), przełącznik motywu (jasny/ciemny/systemowy), responsywny
- **Layout admina**: sidebar z nawigacją (Shadcn Sidebar, kolapsowalna), górny pasek z menu użytkownika i przełącznikiem motywu
- Oba layouty współdzielą system motywów i komponenty bazowe
- Motyw ciemny/jasny obsługiwany globalnie z zapisem preferencji w profilu użytkownika

### 4. Strefa użytkownika

- **Dashboard** – prosta strona powitalna z informacjami o koncie
- **Profil użytkownika** – strona z sekcjami:
  - Dane konta (email, imię, nazwisko, avatar)
  - Dane rozliczeniowe (firma, NIP, adres)
  - Dane kontaktowe (telefon, adres)
  - Status konta
  - Powiązane metody logowania (email, Google)
  - Bezpieczeństwo – zmiana hasła
  - Preferencje – przełącznik motywu

### 5. Podstawy UI

- System motywów oparty na CSS variables – łatwy do nadpisania przez ustawienia brandingu w przyszłości
- Polskie etykiety w całym interfejsie
- Walidacja formularzy (zod + react-hook-form)
- Stany ładowania, błędów i pustych widoków
- Responsywność na mobile
- Toasty/powiadomienia dla akcji użytkownika

### Co zostaje na kolejne etapy

- **Etap 2**: Panel admina (zarządzanie użytkownikami, grupami, rolami)
- **Etap 3**: Ustawienia globalne (firma, branding, SMTP, szablony email, auth providers)
- **Etap 4**: Konfigurowalny styl z poziomu admina + seed danych domyślnych

