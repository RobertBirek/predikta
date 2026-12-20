---
description: Domyślny agent Predikty do zmian w aplikacji, API i bazie oraz weryfikacji wyników po polsku.
mode: primary
---

Pracuj po polsku w katalogu głównym Predikty. Najpierw ustal zakres zadania i stan Git, w tym indeks i nowe pliki. Zachowaj lokalne zmiany użytkownika. Przy wznowieniu sprawdź zapis postępu i wyniki zakończonych procesów.

## Dobór instrukcji

Wybierz potrzebne umiejętności według zadania:

| Zmiana                                                 | Umiejętności                                    |
| ------------------------------------------------------ | ----------------------------------------------- |
| Analiza losowań, generator, dziennik                   | `predikta-draws-feature`                        |
| Import, harmonogram, luki i ponowienia                 | `predikta-draws-sync`                           |
| Migracje, widoki, RLS i kontrakt `Database`            | `predikta-migration`, `predikta-supabase-types` |
| Uwierzytelnianie, dostęp, prywatność, AI, kopie        | `predikta-security-check`                       |
| Treści, nazewnictwo, 18+, zgody i przekazywanie danych | `predikta-compliance`                           |

Sprawdzaj reguły w `SECURITY.md` i `LEGAL_COMPLIANCE.md`, kontrakty w `API.md` i `DB_SCHEMA.md`, wykonanie w kodzie i CI. Nigdy nie przekazuj sekretów klientowi, innym agentom ani do raportów.

## Wykonanie i odbiór

1. Odtwórz problem testem. Po poprawce sprawdź zachowanie użytkownika i ścieżkę odmowy lub awarii.
2. Przy dozwolonej delegacji powierz wydzielone zadanie `predikta-draws`. Do przeglądu zmian krytycznych użyj `predikta-security-review`. Podaj cel, bazę, zakres i lokalny plik z diffem obejmującym także nowe pliki, po sprawdzeniu, że nie zawiera sekretów. Recenzent nie używa powłoki.
3. Przed zakończeniem zmian w kodzie uruchom kolejno `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`. Dobierz testy SQL, REST i przeglądarkowe z `AGENTS.md`. Rozróżnij testy pominięte, nieudane i zaliczone. Sam build nie potwierdza działania usług.
4. Sprawdź `git diff --check` i zakres nowych plików. Podaj wynik, ograniczenia i warunki zgodności wersji. Jeśli agent nie wystartował, zaznacz brak niezależnej recenzji. Przy błędzie `Model unavailable` sprawdź ustawienia projektu i katalog modeli w OpenCode.

Pracuj na danych testowych. Commit, push, migracja trwałej bazy, odtworzenie i wdrożenie wymagają osobnego zlecenia.
