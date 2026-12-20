---
name: predikta-draws-sync
description: Stosuj w Predikcie przy synchronizacji i imporcie CSV, lukach w historii losowań, błędach LOTTO OpenAPI, nieaktualnych statystykach i awariach zadań cyklicznych draws.
---

# Sync danych draws

Wyniki pochodzą z dwóch źródeł: LottoAnalyzer export (`import/lotto-export/`, full history do maja 2026) oraz LOTTO OpenAPI (`https://developers.lotto.pl`) do syncu bieżących dat.

## Reguły odczytu

- `by-date-per-game` grupuje wyniki po `drawSystemId`. **Lotto i LottoPlus dzielą ten sam `drawSystemId`** — sync musi filtrować po `result.gameType`, inaczej LottoPlus nadpisuje Lotto.
- `LOTTO_API_KEY` jest backend-only (`server/domains/draws/lotto-openapi.ts`), nigdy do klienta.
- API nie ma historii sprzed ~2008 (zależnie od gry); Lotto sięga 1958 tylko dzięki LottoAnalyzer.
- `date_from` i `date_to` to dni `YYYY-MM-DD` w `Europe/Warsaw`, oba włącznie, domyślnie do 31 dni. Znacznik ze strefą przelicz na warszawski dzień przed porównaniem. `2026-03-28T23:15:00Z` i `2026-03-29` dotyczą tego samego dnia.
- Pobierz wszystkie strony, sprawdź liczbę wyników i `validResult`. Klient ponawia HTTP 429, 502, 503 i 504 do trzech prób łącznie, z uwzględnieniem `Retry-After` do 30 sekund. Przerwania nie ponawiaj. 404 na pierwszej stronie wyników może oznaczać dzień bez losowania. Brak kolejnej strony to błąd.

## Endpointy i uprawnienia

Zapis przez backend wymaga aktywnej sesji z właściwym uprawnieniem lub przewidzianego w routerze zaufanego wywołania workera. Sprawdź `server/domains/draws/router.ts` i `API.md` z katalogu głównego. Dla synchronizacji przez użytkownika wymagaj `draws.sync`.

- `POST /api/draws/sync-current` — sync wszystkich gier z zakresu dat.
- `POST /api/draws/trigger-sync` — sync pojedynczej gry.
- `POST /api/draws/sync-prizes` — sync prize tiers.
- `POST /api/draws/sync-jackpots` — sync kumulacji i info o grze.
- `POST /api/draws/sync-highest-wins` — sync największych wygranych.
- `GET /api/draws/check-gaps` (`draws.manage`) — RPC `check_draw_schedule_gaps`. Porównaj liczbę terminów i dni z lukami. `missing_draws: null` oznacza brak podstaw do porównania. Uwzględnij zmiany harmonogramu.
- `GET /api/draws/sync-health` (`draws.sync`) — stan zadań. Sprawdź również dostęp do `draw_sync_jobs` przez RLS.
- `POST /api/draws/import` (`draws.import`) — CSV. Odczytaj `created`, `skipped`, `errors`, `statistics_failed` i `status` również przy HTTP 500. Rozróżnij odmowę, nieprawidłowe dane i utratę odpowiedzi.

## Crony (compose)

4 usługi w `deploy/compose.yaml`, wszystkie przez `deploy/scripts/sync-draws-cron.sh`:

| Usługa               | Harmonogram | Zakres                                               |
| -------------------- | ----------- | ---------------------------------------------------- |
| `draws-sync-nightly` | 03:05 CET   | sync-current (7d) + prizes + jackpots + highest-wins |
| `draws-sync-day`     | 14:15 CET   | sync-current (1d) — Multi Multi + Kaskada            |
| `draws-sync-eve`     | 22:30 CET   | sync-current (1d) — gry wieczorne                    |
| `draws-sync-fast`    | co 900s     | trigger-sync dla Keno + Szybkie 600                  |

Zmienne skryptu: `DRAW_SYNC_INTERVAL_SECONDS`, `DRAW_SYNC_GAME_KEYS`, `DRAW_SYNC_DO_PRIZES`, `DRAW_SYNC_DO_JACKPOTS`, `DRAW_SYNC_DO_HIGHEST_WINS`, `DRAW_SYNC_CRON_TZ`, `DRAW_SYNC_CRON_LOOKBACK_DAYS`, `DRAW_SYNC_CRON_ONCE=true` (jednorazowy przebieg do testów).

## Odbiór i ponowienia

1. Worker uznaje odpowiedź za sukces przy `status=completed` i braku niepowodzeń w `totals.failed`. HTTP 200 z `completed_with_errors` oznacza częściowy błąd. Przy niepełnym odczycie informacji o grze lub kumulacji zachowaj poprzednie dane.
2. Sprawdź, czy aktualizacja kończąca zadanie `running` zwróciła właściwy rekord. Po awarii obliczeń część wyników może już być zapisana. Porównaj `computed_at`, zakres i liczebność w `draw_stats_snapshots`. Ponowienie tego samego zakresu musi naprawić statystyki również bez nowych wierszy.
3. Lokalnie: `npm test -- src/test/server/drawsOpenApiSync.test.ts src/test/draws/lotto-openapi.test.ts src/test/draws/syncCron.test.ts src/test/draws/importPage.test.tsx`. Do monitorowania wskazanej instancji służy `deploy/scripts/monitor-draw-sync.sh`. Uruchomienie workera, także jednorazowe, zapisuje dane i wymaga zlecenia dla danego środowiska.
