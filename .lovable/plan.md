

# Plan: Auto-detekcja inicjalizacji bazy — pominięcie wizarda

## Problem

`useSetupCheck` próbuje wywołać `/api/bootstrap/status` (serwer Node.js), który nie działa w Lovable Cloud. Fetch failuje → catch ustawia `"not_initialized"` → użytkownik trafia na `/setup`, mimo że baza jest już zainicjalizowana (`app_setup_config.is_initialized = true`).

## Rozwiązanie

Zmienić `useSetupCheck` aby **najpierw sprawdzał bezpośrednio w Supabase** czy `app_setup_config.is_initialized === true`. Dopiero jeśli to nie zadziała, fallback na bootstrap API.

### Zmiana w `src/hooks/useSetupCheck.ts`

```typescript
import { supabase } from "@/integrations/supabase/client";

async function check() {
  // 1. Sprawdź bezpośrednio w bazie
  const { data } = await supabase
    .from("app_setup_config")
    .select("is_initialized")
    .limit(1)
    .maybeSingle();

  if (data?.is_initialized) {
    setStatus("initialized");
    return;
  }

  // 2. Fallback: bootstrap API (dla środowisk z serwerem Node)
  try {
    const resp = await fetchBootstrapStatus();
    setStatus(resp.status === "ready" ? "initialized" : "not_initialized");
  } catch {
    setStatus("not_initialized");
  }
}
```

To wystarczy — `app_setup_config` ma RLS policy `Anyone authenticated can read setup config` + tabela jest dostępna nawet dla anonowych zapytań jeśli Supabase client jest skonfigurowany (co w Lovable Cloud zawsze jest).

### Dodatkowa zmiana w `SetupWizardPage.tsx`

Na mount wizarda, przed pokazaniem UI, sprawdzić czy baza jest już zainicjalizowana (ten sam query). Jeśli tak → `navigate("/login", { replace: true })` i nie renderować wizarda.

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/hooks/useSetupCheck.ts` | Dodanie query do `app_setup_config` jako primary check |
| `src/pages/SetupWizardPage.tsx` | Guard na mount — redirect jeśli już zainicjalizowane |

Bez zmian w backendzie, SetupGuard, routingu.

