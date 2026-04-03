

## Analiza projektu i rekomendacje

### Co jest już zbudowane

**Autentykacja**: logowanie, rejestracja, reset hasła, Google OAuth, kontekst sesji, protected routes
**Strefa użytkownika**: dashboard (podstawowy), profil z edycją danych, avatar z cropowaniem, zmiana hasła, preferencje motywu
**Panel admina**: zarządzanie użytkownikami (CRUD, role, grupy, statusy), grupy, role, ustawienia (firma, branding, SMTP, szablony email, auth providers, rejestracja)
**Branding**: zaawansowany system kolorów, logotypy, podgląd na żywo, dark/light mode
**Bezpieczeństwo**: RLS na wszystkich tabelach, ochrona przed eskalacją ról, security_invoker na widokach

### Rekomendacje — co warto dodać

#### 1. Logi aktywności (Audit Log)
Tabela `audit_logs` rejestrująca kluczowe akcje: logowanie, zmiana roli, dezaktywacja konta, zmiana ustawień. Widoczna dla adminów z filtrowaniem po użytkowniku, akcji i dacie. Daje wgląd w to, kto co zmienił i kiedy — kluczowe dla bezpieczeństwa i compliance.

#### 2. System powiadomień
Tabela `notifications` z powiadomieniami in-app (np. "Twoje konto zostało aktywowane", "Przypisano Cię do grupy"). Bell icon w headerze z badge'em nieprzeczytanych. Opcjonalnie powiadomienia email (wykorzystując istniejący SMTP i szablony).

#### 3. Strona ustawień użytkownika (`/settings`)
Sidebar już ma link do `/settings`, ale strona nie istnieje. Można dodać: zarządzanie sesjami (lista aktywnych sesji), powiązane konta OAuth, preferencje powiadomień, eksport danych osobowych (RODO).

#### 4. Dashboard admina z wykresami
Obecny dashboard to 3 karty z liczbami. Warto dodać: wykres rejestracji w czasie, aktywność logowań, rozkład ról/statusów, ostatnio zarejestrowani użytkownicy. Wykorzystać dane z `profiles.created_at` i audit logów.

#### 5. Eksport danych użytkowników
Przycisk "Eksportuj CSV" na liście użytkowników w panelu admina. Prosta funkcjonalność, ale przydatna operacyjnie.

#### 6. Dwuskładnikowe uwierzytelnianie (2FA/MFA)
Obsługa TOTP (Google Authenticator) dla użytkowników. Konfiguracja w profilu, wymuszanie przez admina na poziomie ustawień auth.

#### 7. Strona "O aplikacji" / changelog
Wersjonowanie aplikacji widoczne w panelu, informacje o ostatnich zmianach. Przydatne gdy aplikacja jest wdrażana dla klientów.

### Priorytetyzacja

| Priorytet | Funkcja | Uzasadnienie |
|-----------|---------|-------------|
| Wysoki | Audit Log | Bezpieczeństwo, compliance, debugging |
| Wysoki | Strona ustawień użytkownika | Brakujący link w nawigacji |
| Średni | Dashboard admina z wykresami | UX, wartość informacyjna |
| Średni | System powiadomień | UX, komunikacja z użytkownikami |
| Niski | Eksport CSV | Operacyjna wygoda |
| Niski | 2FA/MFA | Zaawansowane bezpieczeństwo |
| Niski | Changelog | Nice-to-have |

### Rekomendacja na następny krok

Sugeruję zacząć od **Audit Logu** — daje natychmiastową wartość bezpieczeństwa i stanowi fundament dla dashboardu z wykresami oraz systemu powiadomień.

