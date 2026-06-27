# Draws Admin Split Design

**Goal:** Rozdzielić moduł `draws` na część użytkownika i część administracyjną tak, aby user widział tylko własne dane konsumpcyjne, a operacje importu, synchronizacji i przeliczania statystyk były kontrolowane przez permissiony.

**Architecture:**
User area pozostaje pod `/draws/*` i zawiera wyłącznie widoki read-only oraz prywatny dziennik i generator. Admin area otrzymuje nowy obszar w sidebarze oraz trasy `/admin/draws/*` dla importu, syncu, statystyk i ustawień. Krytyczne endpointy API dostają backendowe guardy oparte o permissiony `draws.*`, a granty są zarządzane migracją SQL.

**Tech Stack:** React, React Router, TypeScript, Supabase RLS, migracje SQL, Node API.

---

## Zakres

### User `/draws`

- `/draws`
- `/draws/history`
- `/draws/statistics`
- `/draws/generator`
- `/draws/journal`

### Admin `/admin/draws`

- `/admin/draws`
- `/admin/draws/sync`
- `/admin/draws/import`
- `/admin/draws/statistics`
- `/admin/draws/settings`

## Permissiony

- `draws.read`
- `draws.sync`
- `draws.import`
- `draws.manage`
- `draws.settings`

## Granty domyślne

- `super_admin` otrzymuje wszystkie permissiony `draws.*`
- `admin` otrzymuje `draws.read`, `draws.sync`, `draws.import`, `draws.manage`
- `admin` nie otrzymuje `draws.settings` na start

## Backend rules

- `POST /api/draws/trigger-sync` wymaga `draws.sync`
- `POST /api/draws/import` wymaga `draws.import`
- `POST /api/draws/compute-statistics` wymaga `draws.manage`
- Endpointy odczytu pozostają dostępne według obecnych zasad RLS i roli authenticated

## UI rules

- User sidebar nie pokazuje `Import` ani `Synchronizacja`
- Admin sidebar zawiera obszar `Losowania`
- Widoczność pozycji jest filtrowana przez istniejący model permissionów i moduleState

## Non-goals

- Crony i harmonogramy syncu
- AI explanations
- Zmiana modelu danych `draws`
- Zmiana publicznych tras /draws na inne niż opisane powyżej
