---
name: predikta-migration
description: Jak dodać migrację SQL Supabase w Predikcie (nazewnictwo, kolejność, apply-migrations.sh, tracking schema_migrations, weryfikacja). Używaj, gdy dodajesz lub zmieniasz tabelę, widok, RLS, trigger lub seed w supabase/migrations/.
---

# Migracje Supabase w Predikcie

Źródło prawdy: `supabase/migrations/`. `deploy/scripts/apply-migrations.sh` aplikuje pliki w kolejności posortowanej po nazwie, śledząc je w `supabase_migrations.schema_migrations`.

## Nazewnictwo pliku

Format: `YYYYMMDDHHMMSS_opis.sql` — timestamp (UTC) + krótki opis `snake_case`.

Przykłady:
- `20260713120000_fix_draws_user_fk_and_sync_jobs_rls.sql`
- `20260624200000_domain_draws_schema.sql`

Pliki są unikalne po nazwie; timestamp musi być większy od istniejących, żeby migracja poszła po nich.

## Kroki

1. Utwórz plik w `supabase/migrations/` z poprawną nazwą.
2. Napisz idempotentny SQL — najlepiej strzeżony `IF NOT EXISTS` / `DROP ... IF EXISTS`, żeby ponowne uruchomienie nie psuło stanu.
3. Pamiętaj o RLS: każda nowa tabela wymaga `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` + polityk. RLS jest domyślnie wymagane (patrz skill `predikta-security-check`).
4. Zastosuj: `./deploy/scripts/apply-migrations.sh` (wymaga działającego stacka `npm run dev:stack`).
5. Zweryfikuj w DB, że migracja jest w `supabase_migrations.schema_migrations` i że struktura jest poprawna.

## Konwencje schematu

- Zmiany schematu opisuj też w `DB_SCHEMA.md` (źródło prawdy dla kontekstu agentów).
- Klucze pluginów/seedów: nowy plugin wymaga wiersza w `system_modules` + klucza w `PLUGIN_MODULE_KEYS` (`src/config/modules.ts`) + `moduleKey` w `route-config.ts`.
- Wrażliwe wartości (klucze API, sekrety) NIE trafiają do migracji jako plaintext — używaj `vault.secrets`.

## Pułapki

- Nie edytuj już zaaplikowanej migracji (tracking po nazwie pliku) — dodaj nową migrację korygującą.
- Kolejność plików zależy od nazwy, nie od czasu modyfikacji pliku.
- Przy local dev migracje aplikuj przez skrypt, nie ręcznie w Studio.
