---
name: predikta-compliance
description: Reguły LEGAL_COMPLIANCE.md dla Predikty (neutralne nazwy, disclaimery generatora/AI, bramka 18+, cookies consent, AI consent, zakaz marek operatorów). Używaj przy każdej zmianie copy, nazw encji/tras/seedów, UI związanego z grami, generatorami lub AI.
---

# Compliance Predikty

Źródło prawdy: `LEGAL_COMPLIANCE.md`. Te reguły są twardym wymaganiem produktowym i bezpieczeństwa — nie są opcjonalne.

## Tożsamość i nazewnictwo

- Predikta nie jest operatorem hazardu; nie sprzedaje kuponów, nie przyjmuje stawek, nie gwarantuje wygranych.
- Nazwy modułów, folderów, tras, seedów, assetów i tekstów UI muszą być neutralne (bez marek operatorów).
- Nazwy własne gier (Lotto, Eurojackpot, Mini Lotto itp.) dozwolone wyłącznie informacyjnie (art. 156 p.w.p.), żeby użytkownik wiedział, czego dotyczą dane.
- Zakaz logo, kolorystyki i identyfikacji wizualnej operatorów.

## Generator i AI

- Generator i AI explanation wymagają widocznego, stałego disclaimera.
- AI output nie może zawierać obietnic skuteczności ani gwarancji wygranych.
- AI consent musi być pozyskany przed przekazaniem danych użytkownika do dostawcy modelu.

## Compliance shell

- Obszary gier liczbowych wymagają bramki 18+ (`AgeGate` w `src/components/draws/`).
- Cookies consent banner z równą widocznością opcji akceptacji i odrzucenia.
- Stopka aplikacji: regulamin, polityka prywatności, polityka cookies, kontakt, informacja o odpowiedzialnej grze.
- Klauzula braku powiązania z operatorami widoczna tam, gdzie pojawiają się nazwy gier.

## Reklamy i integracje

- Zakaz reklam hazardowych, bukmacherskich i afiliacyjnych z operatorami.
- Zakaz integracji z podmiotami obsługującymi hazard/kasyna.

## Dane użytkownika

- Użytkownik ma prawo eksportu wszystkich swoich danych.
- Użytkownik ma prawo pełnego usunięcia konta i danych (nie tylko deaktywacji).
- Dane dziennika i zachowań traktowane jako wrażliwe etycznie.

## Sprawdzenie przed wysłaniem zmian

Przejdź nowe teksty i nazwy i potwierdź, że żadna z nich nie łamie powyższych reguł. W razie wątpliwości wybierz wersję neutralną.
