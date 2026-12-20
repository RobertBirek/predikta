---
name: predikta-draws-feature
description: Stosuj przy zmianie funkcji draws w Predikcie, analizie wyników, statystykach, generatorze, porównywaniu zestawów, dzienniku, portfelu i stronach użytkownika lub administratora.
---

# Dodawanie funkcji w domenie draws

Ścieżki w instrukcji licz od katalogu głównego repozytorium. Zacznij od przykładu z oczekiwanym wynikiem i testu regresji. Zachowaj surową historię losowań.

## Kolejność pracy

1. **Typy** — dodaj/rozszerz interfejsy w `src/features/domains/draws/types.ts`. Kontrakty muszą odpowiadać kolumnom w `supabase/migrations/` (sprawdź `DB_SCHEMA.md`).
2. **Logika czysta** — `utils.ts` (formatowanie, walidacja zestawów) i `stats.ts` (częstości, heatmapy, odstępy). Logika czysta = łatwe testy jednostkowe.
3. **Hooki** — `hooks.ts` z TanStack Query (`useQuery`/`useMutation`), poprawna invalidation po mutacjach.
4. **Strona** — `src/pages/draws/Draws<X>Page.tsx` (user) lub `src/pages/admin/draws/`. Używaj komponentów z `src/components/draws/`.
5. **Routing** — sprawdź `src/App.tsx`, `DrawsRouteGuard` i wpis w `src/features/routing/app-route-config.ts` (`domain_draws`, użytkownik) lub `src/features/routing/route-config.ts` (`domain_draws_admin`, administrator). Zweryfikuj flagę modułu i uprawnienia.
6. **Backend** — w `server/domains/draws/router.ts` i `permissions.ts` sprawdź sesję, profil, uprawnienie i walidację operacji. Po dodaniu współdzielonego importu serwera sprawdź również `Dockerfile.api` i klasyfikację wydania w `deploy/scripts/lib/web_release.py`.

## Warstwa danych

- W analizie pobieraj `qualified_draw_results` przed sortowaniem i limitem. `reason='tiers'` pozwala wykorzystać liczby, wyklucza kwoty. Przy dodatkowej walidacji dopełniaj próbę kolejnymi stronami. Przykład: po odrzuceniu 2 z pierwszych 530 wyników laboratorium dobiera 2 starsze poprawne. W porównaniu kuponu zachowaj wskazane okno ostatnich N losowań i pokaż liczbę pominiętych.
- Generator: porównaj `selection.ts`, `ticketLimits.ts` i `ticketChecks.ts`. Dla Keno i Multi Multi liczba typów różni się od liczby wylosowanych kul. Tryb i `filters_json.sample_size` dotyczą chwili generowania. Ręczna zmiana usuwa pochodzenie statystyczne i zgodę AI.
- Dziennik i portfel: sprawdź RLS właściciela, zgodność gry i liczb z kuponem, kwoty zerowe, grosze i dane z wielu stron. Pusty wynik usuwania wymaga obsługi błędu.
- Zmiana SQL wymaga `predikta-migration` i `predikta-supabase-types`. Import i synchronizacja przechodzą przez backend (`predikta-draws-sync`).

## Warstwa compliance

- Generator i AI explanation: obowiązkowy, widoczny disclaimer.
- Obszary gier: bramka 18+ (`AgeGate`) i stopka (`ComplianceFooter`).
- Nazwy własne gier tylko informacyjnie, bez logo operatorów (patrz skill `predikta-compliance`).

## Testy

- Logika i hooki: `src/test/draws/`. Widoki: `src/test/pages/draws/`. Obsługa żądań: `src/test/server/`. Dla uprawnień dodaj test odmowy na bazie syntetycznej w `scripts/checks/` lub `src/test/integration/`.
- Konwencja: importuj `describe`/`it`/`expect`/`vi` jawnie z `vitest` (mimo `globals: true` w `vitest.config.ts`).
- Po zakończeniu: `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`.
