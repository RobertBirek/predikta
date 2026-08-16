---
name: predikta-supabase-types
description: Jak zregenerować typy Supabase (src/integrations/supabase/types.ts) z żywej bazy w Predikcie i zweryfikować je tsc -b. Używaj, gdy typy Database są nieaktualne, brakuje tabel w typach (błędy 'never'), po migracjach zmieniających schemat lub gdy typecheck raportuje błędy typu 'Property X does not exist on type never'.
---

# Regeneracja typów Supabase z żywej bazy

`src/integrations/supabase/types.ts` to wygenerowany kontrakt typów `Database`. Gdy jest nieaktualny, `from("tabela")` zwraca `never` i kod przestaje się typecheckować — regenerujesz go z lokalnej bazy Postgres (nie ręcznie).

## Wymagania

- działający stack: `docker compose --env-file deploy/.env -f deploy/compose.yaml up -d` (baza publikowana na `127.0.0.1:${POSTGRES_HOST_PORT}`, domyślnie 15434),
- Supabase CLI (`supabase --version`).

## Procedura

1. Wczytaj sekrety do środowiska:
   ```bash
   set -a && source deploy/.env && set +a
   ```
2. Wygeneruj typy — UWAGA: hasło musi być URL-encoded (`POSTGRES_PASSWORD_URI`), nie surowe (`POSTGRES_PASSWORD` zawiera znaki łamiące URL, np. `/`, `+`, `=`):
   ```bash
   supabase gen types typescript --db-url "postgresql://postgres:${POSTGRES_PASSWORD_URI}@127.0.0.1:${POSTGRES_HOST_PORT:-15434}/postgres" --debug > /tmp/gentypes.log
   ```
   Gotcha: CLI 2.x bez `--debug` potrafi zawisnąć na „error running container" (próbuje helpera w Dockerze). Z `--debug` łączy się bezpośrednio, ale logi debugowe idą do stdout razem z typami.
3. Wytnij z logu sam wygenerowany TypeScript (od linii `export type Json =` do końcowego `} as const`):
   ```bash
   START=$(grep -n "^export type Json =" /tmp/gentypes.log | cut -d: -f1)
   END=$(grep -n "^} as const" /tmp/gentypes.log | tail -1 | cut -d: -f1)
   sed -n "${START},${END}p" /tmp/gentypes.log > src/integrations/supabase/types.ts
   ```
4. Zweryfikuj, że kluczowe tabele są w typach (np. `grep -c "draw_result_tiers:" src/integrations/supabase/types.ts`) i że NIE ma już ręcznego fallbacku `[key: string]:` w `Tables` (to marker starej, nieaktualnej wersji).
5. Sprawdź całość: `npm run typecheck` (`tsc -b`) — regeneracja UJAWNI błędy typów w kodzie, które dotąd maskował fallback. Napraw je po stronie kodu (guardy null, `?? fallback`, casty `Json`), NIE w wygenerowanym pliku.

## Twarde zasady

- NIE edytuj ręcznie wygenerowanego `types.ts` — zawsze regeneruj z DB.
- Nie wstawiaj z powrotem fallbacku `[key: string]:` — maskuje błędy typów.
- Po regeneracji obowiązkowo: `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`.
- Artefakty `supabase/.temp/` i `*.tsbuildinfo` są gitignored — nie commituj ich.
