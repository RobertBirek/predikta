

## Diagnoza poprawek od Claude

Claude wprowadził dwie zmiany:

1. **`README.md`** — rozbudowane Quick Start (✅ OK, neutralna zmiana dokumentacyjna).
2. **`.claude/settings.local.json`** — dodane uprawnienie do `grep` (✅ OK).
3. **Edge functions** (`db-management/index.ts`, `dispatch-webhook/index.ts`) — **usunięte komentarze `// eslint-disable-next-line @typescript-eslint/no-explicit-any`** przed parametrami typu `any`, **bez zmiany samych typów `any`**. To powoduje błędy lintera (a docelowo build).

Dodatkowo build pokazuje **istniejące** błędy TS niezwiązane z ostatnim commitem Claude'a (zostały odsłonięte/są aktywne), które trzeba zaadresować razem:

- `DataTable.tsx:67` — `first` / `second` mogą być `undefined` (wcześniej sprawdzane tylko pod `null`).
- `OnboardingPage.tsx:73` — `updateProfile` może zwrócić `undefined` (gdy brak `user`), więc destrukturyzacja `{ error }` się wywala.
- `AuthSettingsPage.tsx:274,285` i `WebhooksSettingsPage.tsx:312` — `onConfirm` zwraca `Promise<void> | null` (krótkozwarte `&&`), a `ConfirmDialog` oczekuje `void | Promise<void>`.
- `migrationPipeline.test.ts` (4×) — lokalny `RuntimeConfig` w teście zawęża `initialization_mode` do `"attach_existing"`, więc niezgodny z `RuntimeConfigStoreLike` (które używa szerszego `BootstrapRuntimeConfig` z `InitializeMode`).

## Plan naprawy (minimalny diff, bez zmian UI/flow)

### A. Edge functions — przywróć `eslint-disable` (rollback decyzji Claude'a)

Claude usunął komentarze, ale typy zostały `any` — wracamy do stanu sprzed jego commita (nasza wcześniejsza poprawka), bo refaktor do mocnego typowania to oddzielny task:

- `supabase/functions/db-management/index.ts` — przywrócić 2× `// eslint-disable-next-line @typescript-eslint/no-explicit-any` nad `fetchAllRows` i `runImportPreflight`.
- `supabase/functions/dispatch-webhook/index.ts` — przywrócić 3× nad `resolveWebhookSecret`, `insertWebhookAttemptLog`, `dispatchToWebhook`.

### B. `DataTable.tsx` — defensywna obsługa `undefined`

Zmienić warunki sortowania, by traktować `undefined` tak samo jak `null` (lub dodać guard), np.:
```ts
if (first == null) return sortDir === 'asc' ? -1 : 1;
if (second == null) return sortDir === 'asc' ? 1 : -1;
```
(`==` łapie zarówno `null`, jak i `undefined`).

### C. `OnboardingPage.tsx` — bezpieczne odczytanie `error`

`updateProfile` może zwrócić `undefined` (gdy brak usera). Zmienić:
```ts
const result = await updateProfile({ ...form, onboarding_completed: true } as any);
if (result?.error) { ... }
```

### D. `AuthSettingsPage.tsx` + `WebhooksSettingsPage.tsx` — `onConfirm` typ

Zmienić wyrażenia z `confirmX && executeX(...)` na blok funkcyjny zwracający `void`:
```ts
onConfirm={() => {
  if (confirmProvider) executeProviderToggle(confirmProvider);
}}
```
(3 miejsca: 2 w AuthSettingsPage, 1 w WebhooksSettingsPage).

### E. `migrationPipeline.test.ts` — rozszerzyć lokalny typ `RuntimeConfig`

Zmienić `initialization_mode: "attach_existing"` na pełen union zgodny z `BootstrapRuntimeConfig`:
```ts
initialization_mode: "seed_default" | "restore_backup" | "attach_existing";
```
i analogicznie w sygnaturze `save: vi.fn(async (next: RuntimeConfig) => ...)`. Najprościej — zaimportować `BootstrapRuntimeConfig` z `server/bootstrap/types` i go użyć (jedno źródło prawdy).

### F. Smoke check po zmianach

- `npm run typecheck` — wszystkie błędy z listy znikają.
- `npm run lint` — bez nowych warnów na edge functions.
- Test `migrationPipeline.test.ts` — kompiluje się, mocki nadal działają (tylko poszerzony union typu).

## Wpływ na produkt

- **UI bez zmian** (Auth/Webhooks/Onboarding/DataTable zachowują dotychczasowy flow).
- **Edge functions bez zmian behawioralnych** (tylko komentarze lintowe).
- **Testy** — bez zmian w logice asercji, tylko spójność typów z `BootstrapRuntimeConfig`.

## Pliki do edycji (7)

1. `supabase/functions/db-management/index.ts`
2. `supabase/functions/dispatch-webhook/index.ts`
3. `src/features/shared/table/DataTable.tsx`
4. `src/pages/OnboardingPage.tsx`
5. `src/pages/admin/settings/AuthSettingsPage.tsx`
6. `src/pages/admin/settings/WebhooksSettingsPage.tsx`
7. `src/test/migrations/migrationPipeline.test.ts`

