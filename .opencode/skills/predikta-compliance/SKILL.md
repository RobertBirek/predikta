---
name: predikta-compliance
description: Stosuj w Predikcie przy zmianie treści, nazw gier i tras, rejestracji, bramki 18+, generatora, AI, formularzy, cookies, analityki, reklam i przetwarzania danych użytkownika.
---

# Zgodność produktu Predikta

Czytaj `LEGAL_COMPLIANCE.md` z katalogu głównego projektu. Wskaż paragraf i ryzyko, gdy propozycja narusza regułę. Odróżnij kontrole w kodzie od informacji, które musi potwierdzić administrator.

## Tożsamość i nazewnictwo

- Predikta nie jest operatorem hazardu; nie sprzedaje kuponów, nie przyjmuje stawek, nie gwarantuje wygranych.
- Nazwy modułów, folderów, tras, seedów, assetów i tekstów UI muszą być neutralne (bez marek operatorów).
- Nazwy własne gier służą wyłącznie identyfikacji danych (art. 156 p.w.p., §2). Przykład: „Statystyki dla gry Lotto”. Przy nazwach gier pokaż klauzulę braku powiązania z §2.4.
- Zakaz logo, kolorystyki i identyfikacji wizualnej operatorów.

## Generator i AI

- Generator i AI explanation wymagają widocznego, stałego disclaimera.
- Opisuj dane historyczne. Sprawdź również odpowiedzi modelu względem §3.4 (`supabase/functions/_shared/drawContent.ts`). Żadnych obietnic skuteczności ani zachęt do gry.
- Zgoda `consent_given: true` obejmuje jedno wysłanie do AI, także w panelu administratora. Zmiana liczb lub gry wymaga odnowienia zgody. Po odpowiedzi dostawcy, również HTTP 429, zakończ próbę. Automatyczny wybór zapasowego modelu jest dopuszczalny przed wysłaniem.

## Rejestracja i zgody

- Sprawdź rejestrację hasłem oraz OAuth. Wiek 18+ potwierdza backend na podstawie daty i jawnego oświadczenia. Zapisuj oświadczenie bez daty urodzenia. Przy braku dokumentów lub błędzie ich odczytu zablokuj przejście (`ProtectedRoute`, `LegalAcceptancePage`). Przed pokazaniem obszaru gier wymagaj także `AgeGate` w `DrawsRouteGuard`.
- `src/lib/cookieConsent.ts`: analityka, marketing i personalizacja to niezależne cele. Przed wyborem blokuj opcjonalne skrypty i żądania. Stare ogólne przyzwolenie wymaga ponownego wyboru. Przyciski akceptacji i odmowy mają taką samą widoczność.
- W `SiteLinks` sprawdź regulamin, prywatność, cookies, kontakt, odpowiedzialną grę i zmianę zgód. Otwarcie edycji i anulowanie zachowują poprzedni wybór. Po wycofaniu analityki sprawdź zanik kolejnych odsłon i usunięcie `session_id`, także w drugiej karcie. Przetestuj `src/test/cookies` i `src/test/analytics`.
- Publikuj jedynie zatwierdzone informacje (`VITE_PUBLIC_ADMINISTRATOR`, `VITE_PUBLIC_COOKIE_DETAILS`). Dane rozliczeniowe są prywatne. Brak danych, dokumentów lub weryfikacji kategorii reklam zgłoś przed publikacją.

## Reklamy i integracje

- Zakaz reklam hazardowych, bukmacherskich i afiliacyjnych z operatorami.
- Zakaz integracji z podmiotami obsługującymi hazard/kasyna.

## Dane użytkownika

- Użytkownik ma prawo eksportu wszystkich swoich danych.
- Użytkownik ma prawo pełnego usunięcia konta i danych (nie tylko deaktywacji).
- Dane dziennika i zachowań traktowane jako wrażliwe etycznie.
- Formularze anonimowe wymagają odrębnego potwierdzenia tożsamości przed wydaniem danych. Zapis do newslettera wymaga potwierdzenia jednorazowym linkiem. Odpowiedź publiczna nie ujawnia stanu subskrypcji.
