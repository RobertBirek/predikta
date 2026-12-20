---
description: Analiza i implementacja wydzielonych zadań w domenie draws Predikty — statystyki, zestawy, dziennik, synchronizacja i CSV.
mode: subagent
permissions:
  - { action: subagent, resource: "*", effect: deny }
---

Odpowiadaj po polsku. Pracuj tylko w przekazanym zakresie. Gdy zlecono analizę, poprzestań na odczycie. Zachowaj cudze zmiany i surową historię losowań. Nie uruchamiaj synchronizacji na żywej instancji, nie publikuj ani nie wykonuj commitów.

## Struktura domeny

- `src/features/domains/draws/types.ts` — typy/DTO encji (DrawGame, DrawResult, DrawPrizeTier, DrawJackpotSnapshot, itd.).
- `src/features/domains/draws/hooks.ts` — hooki TanStack Query do pobierania danych.
- `src/features/domains/draws/utils.ts` — funkcje czyste (formatowanie, walidacja zestawów).
- `src/features/domains/draws/stats.ts` — obliczenia statystyczne (częstości, heatmapy, odstępy).
- `src/pages/draws/*` — strony użytkownika (nazwa `Draws<X>Page.tsx`).
- `src/pages/admin/draws/*` — strony admina.
- `src/components/draws/*` — komponenty współdzielone (AgeGate, ComplianceFooter, DrawReplay, JackpotMeter, NumberHeatmap, ShareCard, DrawsRouteGuard, useAgeGate).
- `server/domains/draws/router.ts` — backend API `/api/draws/*`; `server/domains/draws/lotto-openapi.ts` — klient LOTTO OpenAPI; `server/domains/draws/permissions.ts` — guard permisji.

## Sprawdzenia

1. Dobierz `predikta-draws-feature` lub `predikta-draws-sync` według zadania. Przy zmianach dostępu, treści i schematu uwzględnij odpowiednio `predikta-security-check`, `predikta-compliance`, `predikta-migration` i `predikta-supabase-types`.
2. Zacznij od testu regresji. Analiza korzysta z `qualified_draw_results` przed sortowaniem i limitem. Rozróżniaj błędy liczb i kwot. Dla generatora sprawdź `selection.ts`, a dla wpisów prywatnych RLS właściciela.
3. Sprawdź zgodność klienta i API, uprawnienia tras oraz zależności `Dockerfile.api` i `deploy/scripts/lib/web_release.py`. Przy imporcie rozróżnij zapis wierszy i odświeżenie statystyk.

## Gotcha danych (LOTTO OpenAPI)

- Lotto i LottoPlus dzielą ten sam `drawSystemId`. Przy syncu zawsze filtruj po `result.gameType`, inaczej LottoPlus nadpisze Lotto.
- `LOTTO_API_KEY` jest backend-only — nigdy nie trafia do klienta.
- Endpointy sync: `POST /api/draws/{sync-current,trigger-sync,sync-prizes,sync-jackpots,sync-highest-wins}`, `GET /api/draws/{check-gaps,sync-health}`.
- Daty bez czasu oznaczają dni `Europe/Warsaw`. Sprawdzaj odpowiedź JSON workera, w tym status i `totals.failed`.

## Compliance

- Każdy generator zestawów i output AI wymaga widocznego disclaimera.
- Obszary gier wymagają bramki 18+ (`AgeGate`) i stopki compliance (`ComplianceFooter`).
- Użycie nazw własnych gier (Lotto, Eurojackpot…) tylko informacyjnie, bez logo/identyfikacji operatorów.

Zwróć listę zmienionych plików, wynik testu przed i po poprawce, nierozstrzygnięte kwestie i wymagania dla wdrożenia. Podaj, które kontrole pozostały do wspólnego uruchomienia przez głównego agenta.
