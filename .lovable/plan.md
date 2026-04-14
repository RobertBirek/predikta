

# Plan: Auto-detekcja aktywnego połączenia Supabase w Setup Wizard

## Problem

Setup Wizard zawsze wymaga ręcznego wpisywania URL, Anon Key i Service Role Key, mimo że aplikacja ma już aktywne połączenie z Supabase (zmienne `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` z `.env`). Wizard powinien wykryć to połączenie, automatycznie przetestować je i pozwolić przeskoczyć kroki konfiguracyjne.

## Rozwiązanie

### Nowy krok 0 — detekcja środowiska (przed obecnym krokiem 0)

Na wejściu do wizarda (`useEffect` na mount):
1. Odczytaj `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` z `import.meta.env`
2. Jeśli obie zmienne istnieją → pokaż stan „Wykryto aktywne połączenie" z detalami (URL, zamaskowany klucz)
3. Automatycznie wywołaj `testBootstrapConnection` z tymi danymi (Service Role Key nie jest dostępny w env klienckim — test będzie ograniczony do API ping, ale wystarczy do potwierdzenia że połączenie żyje)
4. Jeśli test OK → wypełnij pola `sbUrl`, `sbAnonKey`, oznacz `sbType` jako `"cloud"`, i zaproponuj przejście od razu do kroku Source (krok 4) lub Summary (krok 5)

### Zmiany w `SetupWizardPage.tsx`

1. **Nowy stan**: `envDetected: boolean`, `envChecking: boolean`, `envCheckResult: "ok" | "failed" | null`
2. **`useEffect` na mount**: sprawdź env vars, jeśli znalezione → auto-fill pola + testuj połączenie przez `fetchBootstrapStatus()` (już dostępne, nie wymaga service key)
3. **Nowy UI w kroku 0 (Tryb)**: jeśli `envDetected`:
   - Karta informacyjna u góry: „Wykryto aktywne połączenie z Supabase Cloud" z URL i statusem (badge Połączono / Błąd)
   - Przycisk „Użyj tego połączenia" → ustawia `sbType="cloud"`, wypełnia pola, ustawia `connectionTested=true`, przeskakuje do kroku 4 (Source) lub 5 (Summary)
   - Opcja „Skonfiguruj ręcznie" → kontynuuje normalny flow
4. **Logika `canProceed`/`getVisibleSteps`**: bez zmian strukturalnych — auto-fill po prostu ustawia wartości i przeskakuje kroki

### Jak działa detekcja

- `import.meta.env.VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` są zawsze dostępne w Lovable Cloud
- Service Role Key NIE jest dostępny po stronie klienta — ale do sprawdzenia czy połączenie żyje wystarczy `fetchBootstrapStatus()` lub proste `fetch(url + "/auth/v1/health")`
- Jeśli użytkownik wybierze „Użyj tego połączenia", Service Role Key będzie nadal wymagany w kroku Summary/Init — wizard musi go poprosić przed wykonaniem `executeSetup`

### Poprawka: Service Role Key

Skoro env nie ma service role key, wizard po wybraniu „Użyj tego połączenia":
- Przeskakuje do kroku 2 (Połączenie) z pre-filled URL i Anon Key (readonly)
- Użytkownik musi wpisać tylko Service Role Key
- Następnie test (krok 3) i dalej normalnie

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/pages/SetupWizardPage.tsx` | Detekcja env vars, auto-fill, nowa karta w kroku 0, skip logic |

Bez zmian w backendzie, routingu, sidebarze.

