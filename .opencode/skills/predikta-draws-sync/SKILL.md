---
name: predikta-draws-sync
description: Workflow synchronizacji wyników losowań w Predikcie (LOTTO OpenAPI, gotcha gameType Lotto/LottoPlus, endpointy sync, crony compose, monitoring draw_sync_jobs). Używaj, gdy pracujesz nad syncem danych draws, importem wyników, lukami w danych lub debugowaniem cronów sync.
---

# Sync danych draws

Wyniki pochodzą z dwóch źródeł: LottoAnalyzer export (`import/lotto-export/`, full history do maja 2026) oraz LOTTO OpenAPI (`https://developers.lotto.pl`) do syncu bieżących dat.

## Kluczowe gotcha

- `by-date-per-game` grupuje wyniki po `drawSystemId`. **Lotto i LottoPlus dzielą ten sam `drawSystemId`** — sync musi filtrować po `result.gameType`, inaczej LottoPlus nadpisuje Lotto.
- `LOTTO_API_KEY` jest backend-only (`server/domains/draws/lotto-openapi.ts`), nigdy do klienta.
- API nie ma historii sprzed ~2008 (zależnie od gry); Lotto sięga 1958 tylko dzięki LottoAnalyzer.

## Endpointy backendu

- `POST /api/draws/sync-current` — sync wszystkich gier z zakresu dat.
- `POST /api/draws/trigger-sync` — sync pojedynczej gry.
- `POST /api/draws/sync-prizes` — sync prize tiers.
- `POST /api/draws/sync-jackpots` — sync kumulacji i info o grze.
- `POST /api/draws/sync-highest-wins` — sync największych wygranych.
- `GET /api/draws/check-gaps` — detekcja luk (limit 1000 wierszy).
- `GET /api/draws/sync-health` — status ostatnich sync-jobów.

## Crony (compose)

4 usługi w `deploy/compose.yaml`, wszystkie przez `deploy/scripts/sync-draws-cron.sh`:

| Usługa | Harmonogram | Zakres |
|---|---|---|
| `draws-sync-nightly` | 03:05 CET | sync-current (7d) + prizes + jackpots + highest-wins |
| `draws-sync-day` | 14:15 CET | sync-current (1d) — Multi Multi + Kaskada |
| `draws-sync-eve` | 22:30 CET | sync-current (1d) — gry wieczorne |
| `draws-sync-fast` | co 900s | trigger-sync dla Keno + Szybkie 600 |

Zmienne skryptu: `DRAW_SYNC_INTERVAL_SECONDS`, `DRAW_SYNC_GAME_KEYS`, `DRAW_SYNC_DO_PRIZES`, `DRAW_SYNC_DO_JACKPOTS`, `DRAW_SYNC_DO_HIGHEST_WINS`, `DRAW_SYNC_CRON_TZ`, `DRAW_SYNC_CRON_LOOKBACK_DAYS`, `DRAW_SYNC_CRON_ONCE=true` (jednorazowy przebieg do testów).

## Monitoring

```bash
./deploy/scripts/monitor-draw-sync.sh
```

Ręcznie:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select job_type, status, records_created, records_updated, records_skipped, created_at, finished_at
    from draw_sync_jobs
    order by created_at desc
    limit 20;
  "
```

## Debugowanie

- 503 z LOTTO API → sprawdź nagłówek `User-Agent` w kliencie (`lotto-openapi.ts`).
- Luka w wynikach → `GET /api/draws/check-gaps`, potem `sync-current` dla brakującego zakresu.
- Joby sync są agregowane (rows deduplikowane) — patrz `sync-health`.
