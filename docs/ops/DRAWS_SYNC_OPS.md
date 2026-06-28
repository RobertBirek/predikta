# Draws sync — operacje i monitoring

## 4 workery cron

| Usługa               | Harmonogram | Co robi                                              |
| -------------------- | ----------- | ---------------------------------------------------- |
| `draws-sync-nightly` | 03:05 CET   | sync-current (7d) + prizes + jackpots + highest-wins |
| `draws-sync-day`     | 14:15 CET   | sync-current (1d) — łapie losowania 14:00            |
| `draws-sync-eve`     | 22:30 CET   | sync-current (1d) — łapie losowania 20–22:00         |
| `draws-sync-fast`    | co 900s     | Keno + Szybkie 600                                   |

## Skrypt uniwersalny

`deploy/scripts/sync-draws-cron.sh` wspiera zmienne:

| Zmienna                        | Opis                                                |
| ------------------------------ | --------------------------------------------------- |
| `DRAW_SYNC_INTERVAL_SECONDS`   | tryb interwałowy (zamiast czasowego)                |
| `DRAW_SYNC_GAME_KEYS`          | klucze do per-game trigger (np. `keno,szybkie_600`) |
| `DRAW_SYNC_DO_PRIZES`          | flaga: sync-prizes po sync-current                  |
| `DRAW_SYNC_DO_JACKPOTS`        | flaga: sync-jackpots po sync-current                |
| `DRAW_SYNC_DO_HIGHEST_WINS`    | flaga: sync-highest-wins po sync-current            |
| `DRAW_SYNC_CRON_TZ`            | strefa czasowa (domyślnie `Europe/Warsaw`)          |
| `DRAW_SYNC_CRON_LOOKBACK_DAYS` | okno wstecz                                         |
| `DRAW_SYNC_LOG_PREFIX`         | prefix logu                                         |
| `DRAW_SYNC_CRON_ONCE=true`     | jednorazowe uruchomienie (do testów)                |

Test pojedynczego przebiegu:

```bash
DRAW_SYNC_CRON_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm draws-sync-nightly
```

## Endpointy API

| Ścieżka                        | Metoda | Uprawnienie        | Opis                               |
| ------------------------------ | ------ | ------------------ | ---------------------------------- |
| `/api/draws/sync-current`      | POST   | draws.sync         | sync wszystkich gier z zakresu dat |
| `/api/draws/trigger-sync`      | POST   | draws.sync         | sync pojedynczej gry               |
| `/api/draws/sync-prizes`       | POST   | draws.sync         | sync prize tiers                   |
| `/api/draws/sync-jackpots`     | POST   | draws.sync         | sync kumulacji i info o grze       |
| `/api/draws/sync-highest-wins` | POST   | draws.sync         | sync największych wygranych        |
| `/api/draws/sync-health`       | GET    | dowolny zalogowany | status ostatnich sync-jobów        |
| `/api/draws/check-gaps`        | GET    | draws.manage       | detekcja luk historycznych         |

## Monitoring

### Skrót lokalny

```bash
./deploy/scripts/monitor-draw-sync.sh
```

### Ręczne zapytanie

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select job_type, status,
      records_created, records_updated,
      created_at, finished_at, error_message
    from draw_sync_jobs
    order by created_at desc
    limit 30;
  "
```

### Healthcheck API

```bash
curl -H "Authorization: Bearer <jwt>" \
  -H "apikey: <anon_key>" \
  http://<host>:<port>/api/draws/sync-health
```

## Stan danych (ostatnia aktualizacja)

| Gra           | Wyniki  | Od         | Do      |
| ------------- | ------- | ---------- | ------- |
| Lotto         | 6,348   | 1958-04-12 | bieżący |
| Eurojackpot   | 675     | 2017-09-15 | bieżący |
| Mini Lotto    | 7,359   | 1976-03-30 | bieżący |
| Multi Multi   | 12,436  | 2009-06-15 | bieżący |
| Ekstra Pensja | 3,701   | 2014-10-19 | bieżący |
| Lotto Plus    | 2,156   | 2012-09-15 | bieżący |
| Ekstra Premia | 2,573   | 2019-06-11 | bieżący |
| Kaskada       | 7,640   | 2016-01-11 | bieżący |
| Keno          | 678,910 | 2008-05-26 | bieżący |
| Szybkie 600   | 584,564 | 2020-01-31 | bieżący |

## LOTTO API uwagi

- API NIE ma historii sprzed ~2008. Dane od 1958 pochodzą z LottoAnalyzer export.
- Lotto i LottoPlus dzielą `drawSystemId` — sync filtruje po `result.gameType`.
- `User-Agent` (Chrome/125) wymagany do ominięcia Cloudflare blokady.
- Retry z backoff na 429 (rate limit).
