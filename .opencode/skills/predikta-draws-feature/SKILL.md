---
name: predikta-draws-feature
description: Checklist dodawania funkcji w domenie draws Predikty (typy → hooki → utils/stats → strona → route-config → migracja RLS → permission → test). Używaj, gdy budujesz, rozszerzasz lub zmieniasz funkcję analizy losowań, generator, statystykę lub stronę draws.
---

# Dodawanie funkcji w domenie draws

Używaj tej checklisty przy każdej zmianie w domenie `draws`, żeby nie pominąć żadnej z 6 warstw, przez które przechodzi funkcja.

## Kolejność pracy

1. **Typy** — dodaj/rozszerz interfejsy w `src/features/domains/draws/types.ts`. Kontrakty muszą odpowiadać kolumnom w `supabase/migrations/` (sprawdź `DB_SCHEMA.md`).
2. **Logika czysta** — `utils.ts` (formatowanie, walidacja zestawów) i `stats.ts` (częstości, heatmapy, odstępy). Logika czysta = łatwe testy jednostkowe.
3. **Hooki** — `hooks.ts` z TanStack Query (`useQuery`/`useMutation`), poprawna invalidation po mutacjach.
4. **Strona** — `src/pages/draws/Draws<X>Page.tsx` (user) lub `src/pages/admin/draws/`. Używaj komponentów z `src/components/draws/`.
5. **Routing** — wpis w `src/features/routing/route-config.ts` z `moduleKey: "domain_draws"` (user) lub `"domain_draws_admin"` (admin). To źródło prawdy dla etykiet, ikon i permisji.
6. **Backend/RLS (jeśli potrzebne)** — migracja w `supabase/migrations/` + endpoint w `server/domains/draws/router.ts`.

## Warstwa danych

- Nowe tabele/widoki wymagają migracji (patrz skill `predikta-migration`).
- RLS domyślnie aktywne; dane właściciela (`journal`, `my_plays`) muszą być owner-scoped.
- Sync/import wyłącznie przez trusted backend paths (`server/domains/draws/`), nigdy z klienta.

## Warstwa compliance

- Generator i AI explanation: obowiązkowy, widoczny disclaimer.
- Obszary gier: bramka 18+ (`AgeGate`) i stopka (`ComplianceFooter`).
- Nazwy własne gier tylko informacyjnie, bez logo operatorów (patrz skill `predikta-compliance`).

## Testy

- Testy jednostkowe logiki czystej w `utils.ts`/`stats.ts` — pliki testowe domeny draws leżą scentralizowane w `src/test/draws/` (NIE obok plików źródłowych).
- Konwencja: importuj `describe`/`it`/`expect`/`vi` jawnie z `vitest` (mimo `globals: true` w `vitest.config.ts`).
- Po zakończeniu: `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`.
