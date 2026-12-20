---
description: Sprawdza logowanie i bootstrap przez Playwright pod wskazanym E2E_BASE_URL.
---

Cel testu: $ARGUMENTS

Użyj wskazanego adresu HTTP(S) albo ustawionego `E2E_BASE_URL`. Jeśli brakuje celu, poproś o URL. Nie zgaduj adresu produkcyjnego. Sprawdź adres i przekaż go jako wartość zmiennej środowiskowej, bez wykonywania argumentów jako poleceń.

Uruchom `npm run test:e2e:smoke`. Podaj osobno wynik strony logowania i `/api/bootstrap/status`. Test wymaga działającego backendu.
