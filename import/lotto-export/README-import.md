# LottoAnalyzer — eksport danych do self-hosted Supabase

Wygenerowane: dane LOTTO (publiczne, bez danych użytkownika) z Lovable Cloud.

## Zawartość paczki

| Plik | Rozmiar | Opis |
|---|---|---|
| `schema-reference.sql` | 38 KB | Pełny zrzut DDL schematu `public` z Lovable Cloud — **referencja**. Nie ładuj go wprost na świeży self-hosted; zamiast tego użyj migracji z repo (`supabase/migrations/`) przez `supabase db push` z Supabase CLI. |
| `data-small.sql` | 56 KB | `INSERT ... ON CONFLICT DO NOTHING` dla `games` (10), `game_schedules` (71), `sync_jobs` (46). |
| `data-large-copy.sql.gz` | 60 MB | `pg_dump` z `COPY ... FROM stdin` dla `draw_results` (1 299 086) + `prize_tiers` (22 057). Format COPY = ~50× szybszy załadunek niż INSERT-y. |
| `games.csv` / `game_schedules.csv` / `sync_jobs.csv` | <12 KB | CSV (alternatywa do `\copy`). |
| `draw_results.csv.gz` | 59 MB | CSV (alternatywa do `\copy`). |
| `prize_tiers.csv.gz` | 828 KB | CSV (alternatywa do `\copy`). |
| `game_stats_snapshots.csv`, `imports.csv` | — | Puste, pominięte przy imporcie. |

Nie eksportowane (intencjonalnie): `user_plays`, `user_favorite_numbers`, `generated_sets`, `user_roles`, `ai_analyses`, `app_settings`, `user_transactions`, `play_subscriptions`, `auth.*`, bucket `game-logos`.

---

## Kroki importu na self-hosted

### 1. Załóż schema (jeśli baza jest pusta)

Z katalogu repo aplikacji:

```bash
supabase link --project-ref <twoj-ref>   # albo wskaż URL self-hosted
supabase db push
```

Powinno wykonać wszystkie migracje z `supabase/migrations/` — w tym tabele, funkcje (`has_role`, `count_draws_without_prizes`, `draws_without_prizes`, `update_updated_at_column`, `is_app_admin`), RLS i GRANT-y.

> Jeśli wolisz ręcznie: użyj `schema-reference.sql` jako szablonu, ale pamiętaj że zawiera Supabase-specific helpery (extensions, role) — preferuj `supabase db push`.

### 2. Załaduj dane

```bash
export PGURL="postgres://postgres:<haslo>@<host>:5432/postgres"

# 2a. małe tabele (idempotentne)
psql "$PGURL" -f data-small.sql

# 2b. duży dump (draw_results + prize_tiers) — szybka ścieżka COPY
gunzip -c data-large-copy.sql.gz | psql "$PGURL" -v ON_ERROR_STOP=1
```

Alternatywnie z CSV (jeśli wolisz `\copy`):

```bash
gunzip -k draw_results.csv.gz prize_tiers.csv.gz
psql "$PGURL" <<'SQL'
\copy public.games            FROM 'games.csv'            CSV HEADER
\copy public.game_schedules   FROM 'game_schedules.csv'   CSV HEADER
\copy public.draw_results     FROM 'draw_results.csv'     CSV HEADER
\copy public.prize_tiers      FROM 'prize_tiers.csv'      CSV HEADER
\copy public.sync_jobs        FROM 'sync_jobs.csv'        CSV HEADER
SQL
```

Kolejność FK: `games` → `game_schedules` → `draw_results` → `prize_tiers`.

### 3. Sanity-check

```sql
SELECT 'games', count(*) FROM public.games UNION ALL
SELECT 'game_schedules', count(*) FROM public.game_schedules UNION ALL
SELECT 'draw_results', count(*) FROM public.draw_results UNION ALL
SELECT 'prize_tiers', count(*) FROM public.prize_tiers UNION ALL
SELECT 'sync_jobs', count(*) FROM public.sync_jobs;
```

Oczekiwane:

| tabela | rows |
|---|---|
| games | 10 |
| game_schedules | 71 |
| draw_results | 1 299 086 |
| prize_tiers | 22 057 |
| sync_jobs | 46 |

### 4. Konto admina

`auth.users` nie jest eksportowane. Po imporcie:

1. Zarejestruj swoje konto przez Supabase Studio self-hosted (Authentication → Users → Add user).
2. Dodaj rolę admina:
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   VALUES ('<twoje-uuid-z-auth.users>', 'admin');
   ```

### 5. Edge functions

Wdróż z repo aplikacji:

```bash
supabase functions deploy sync-lotto
# … i pozostałe z supabase/functions/
supabase secrets set LOTTO_API_KEY=<...> LOVABLE_API_KEY=<...>
```

`SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` self-hosted ustawia sam.

### 6. Storage (opcjonalnie)

Bucket `game-logos` nie został wyeksportowany. Jeśli go potrzebujesz, utwórz ręcznie w Supabase Studio (Storage → New bucket → public) i wgraj logo gier ponownie.

---

## Przepięcie aplikacji na self-hosted

Po implementacji przez Lovable: zaktualizuj `.env`:

```
VITE_SUPABASE_URL=https://<twoj-self-hosted>
VITE_SUPABASE_PUBLISHABLE_KEY=<anon-key-z-self-hosted>
VITE_SUPABASE_PROJECT_ID=<ref>
```

Po przepięciu aplikacja przestaje korzystać z Lovable Cloud — kolejne migracje wykonujesz lokalnie przez `supabase db push`.
