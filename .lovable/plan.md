

# Podsumowanie ostatnich migracji od Codex (P0 batch — 2026-04-19)

Codex dodał trzy migracje hardeningowe (P0), wszystkie spójne z `DB_SCHEMA.md` i `SECURITY.md`. **Wszystkie są już zaaplikowane w bazie** i kompatybilne z aktualnym frontendem.

## C-01: Brakujące tabele (`20260419100000`)

Dodano trzy tabele wymagane przez DB_SCHEMA.md, których wcześniej brakowało:

- **`webhook_events`** — katalog typów eventów webhookowych (PK = `code`). Seed 20 eventów (m.in. `user.created`, `settings.smtp_updated`, `branding.updated`, plus legacy aliasy dla wstecznej kompatybilności).
- **`migration_jobs`** — śledzenie zadań migracji DB (status: queued/running/succeeded/failed/cancelled, preflight + cutover JSON).
- **`connection_profiles_meta`** — metadane profili połączeń (label, kind, host) **bez sekretów** (komentarz w DB to wymusza).

RLS na wszystkich: SELECT dla authenticated (webhook_events) lub super_admin (migration_jobs, connection_profiles_meta), pełne zarządzanie tylko super_admin.

## C-02: Kontrakt `profiles` (`20260419101000`)

Decyzja architektoniczna: **Option B** — zachowanie aktualnego modelu:
- `profiles.id` = techniczny PK (UUID),
- `profiles.user_id` = mostek do `auth.users.id` (UNIQUE + FK z CASCADE).

Wymuszono `user_id NOT NULL`, dodano UNIQUE i FK jeśli ich brakowało. Frontend (`useProfile`, `adminUsersApi`, RLS) już konsekwentnie używa `user_id` — **bez konieczności zmian w kodzie**.

## C-03: Audit logs backend-only (`20260419102000`)

**Krytyczna zmiana bezpieczeństwa:** Usunięto policy `"Authenticated users can insert audit logs"` (pozwalała każdemu zalogowanemu wstawiać dowolne wpisy audytowe — naruszenie SECURITY.md).

Dodano funkcję `public.log_audit_event(...)` z `SECURITY DEFINER`, która:
- waliduje `auth.uid()` (rzuca `unauthorized` dla anon),
- waliduje, że `action` nie jest pusty,
- normalizuje pola (trim, NULL dla pustych stringów),
- wstawia z aktualnym `actor_id` z sesji.

GRANT EXECUTE tylko dla `authenticated`. **`src/lib/auditLog.ts` już używa `supabase.rpc('log_audit_event', ...)`** — pełna spójność.

## Status — nic do zrobienia

| Migracja | Wymaga zmian w kodzie? |
|----------|------------------------|
| C-01 (nowe tabele) | Nie. Tabele gotowe pod przyszłe Migration Center / Webhook Catalog UI. |
| C-02 (profiles) | Nie. Frontend już używa `user_id`. |
| C-03 (audit RPC) | Nie. `auditLog.ts` już woła RPC. |

Wszystkie zmiany są zgodne z zasadami z `AGENTS.md` (minimalny diff, brak ingerencji w UI, backend hardening).

