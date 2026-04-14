

# Plan: Poprawa czytelności Setup Wizard + fix build errors

## Problem
1. Stepper na `/setup` jest nieczytelny — etykiety kroków są obcięte (`Ty...`, `Poł...`, `Źró...`, `Inicjali...`) przez `truncate` + zbyt mało miejsca
2. 3 błędy TypeScript w `supabase/functions/db-management/index.ts` (unknown type) i 1 w `server/backups/service.ts` (FileObject cast)

## Rozwiązanie

### A. `SetupStepper.tsx` — przeprojektowanie na czytelny stepper

Zamiast jednolinijkowego flex z truncate, zastosować:
- Stepper jako wiersz z numerami kroków i **pełnymi** etykietami pod nimi (nie obok)
- Numer w kółku, pod nim label (text-center, bez truncate)
- Connector line między kółkami (nie między kółkiem a labelem)
- Na mobile: ukryć labele, zostawić same numery + connector
- Na desktop: pełne etykiety widoczne pod numerami

Layout:
```text
  (1)───(2)───(3)───(4)───(5)───(6)───(7)
 Tryb  Typ   Poł.  Test  Źródło Pods. Init.
```

### B. Build errors — 3 pliki

1. **`supabase/functions/db-management/index.ts`**:
   - Linia 145: `(e as Error).message`
   - Linia 267: `fetchAllRows(supabase as any, table)`
   - Linia 356: `(err as Error).message`

2. **`server/backups/service.ts`**:
   - Linia 308: zmienić cast na `(data ?? []) as unknown as Array<Record<string, unknown>>`

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/components/SetupStepper.tsx` | Redesign — etykiety pod numerami, bez truncate |
| `supabase/functions/db-management/index.ts` | Fix 3 × unknown type errors |
| `server/backups/service.ts` | Fix FileObject cast |

