

# Plan: Auto-połączenie z Lovable Cloud bez Service Role Key

## Problem

Gdy Lovable Cloud automatycznie skonfiguruje połączenie, użytkownik widzi formularz z prośbą o Service Role Key, którego nie ma skąd pobrać. Service Role Key jest już dostępny w edge function (`SUPABASE_SERVICE_ROLE_KEY`), więc wizard nie powinien go wymagać.

## Rozwiązanie

Gdy wykryto aktywne połączenie Lovable Cloud i health check przeszedł OK, przycisk „Użyj tego połączenia" powinien:

1. Ustawić `sbType = "cloud"`, wypełnić `sbUrl` i `sbAnonKey` z env
2. Oznaczyć `sbServiceKey` jako specjalny marker `"__CLOUD_MANAGED__"` (nie będzie wysyłany do bootstrap API — edge function sam użyje swojego klucza)
3. **Pominąć kroki 1 (Typ bazy), 2 (Połączenie) i 3 (Test)** — przeskoczyć od razu do kroku 4 (Źródło danych)
4. Oznaczyć `connectionTested = true` (health check wystarczy)

### Zmiany w `executeSetup()`

Gdy `sbServiceKey === "__CLOUD_MANAGED__"`:
- Zamiast wywoływać `testBootstrapConnection` i `initializeBootstrap` z klienta, wywołać edge function `db-management` z akcją `seed` — ta funkcja **już ma** service role key z `Deno.env`
- Edge function `db-management` obsługuje seed, test-connection i status bez potrzeby podawania service role key z klienta

### Zmiany w `getVisibleSteps()` i `canProceed()`

Gdy `envDetected && envCheckResult === "ok"` i użytkownik kliknął „Użyj tego połączenia":
- Ukryć kroki: Typ bazy (1), Połączenie (2), Test (3)
- Widoczne kroki: Tryb (0) → Źródło danych (4) → Podsumowanie (5) → Inicjalizacja (6)

### Zmiany w UI kroku 0

- Tekst w karcie detekcji zmienić z „będziesz musiał podać tylko Service Role Key" na „Połączenie jest w pełni skonfigurowane — przejdź do wyboru danych"
- Przycisk „Użyj tego połączenia" przeskakuje do kroku źródła danych (nie do połączenia)

## Plik do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/pages/SetupWizardPage.tsx` | Zmiana `useDetectedConnection()`, `getVisibleSteps()`, `canProceed()`, `executeSetup()`, tekst karty detekcji |

Bez zmian w edge functions — `db-management` już obsługuje ten scenariusz.

