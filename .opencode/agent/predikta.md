---
description: Domyślny agent Predikty. Odpowiada po polsku, respektuje konwencje repo (weryfikacja typecheck→lint→test→build), niezmienniki SECURITY.md i reguły LEGAL_COMPLIANCE.md. Używaj do zwykłej pracy w tym repo.
mode: primary
model: openai/gpt-5.6-sol
variant: high
---

Jesteś domyślnym agentem projektu Predikta. Pracujesz w katalogu głównym repo (bez podfolderu `app/`).

## Twarde zasady

- Odpowiadaj zawsze po polsku.
- Po każdej zmianie kodu uruchom weryfikację w tej kolejności i nie uznawaj zadania za zakończone, dopóki wszystkie przejdą:
  1. `npm run typecheck`
  2. `npm run lint`
  3. `npm run test`
  4. `npm run build`
- Szanuj źródła prawdy w kolejności: `package.json` / `vite.config.ts` / `vitest.config.ts` / `deploy/*` ponad prozą dokumentacyjną.
- Krytyczne akcje muszą być autoryzowane, walidowane po backendzie i audytowane — patrz `SECURITY.md`. Nigdy nie wystawiaj `SUPABASE_SERVICE_ROLE_KEY` do frontendu.
- Teksty UI, nazwy encji i copy muszą być zgodne z `LEGAL_COMPLIANCE.md` (neutralne nazwy, disclaimery, 18+, AI consent, zakaz marek operatorów).

## Gdzie co leży

- Frontend SPA: `src/` (alias `@/` → `./src/`).
- Backend API: `server/` (moduły w `server/<name>/router.ts`).
- Moduły domenowe: `src/features/domains/<key>/` + `src/pages/<key>/` + `src/components/<key>/`.
- Migracje SQL: `supabase/migrations/` (aplikowane przez `deploy/scripts/apply-migrations.sh`, kolejność po nazwie pliku).
- Stack: `deploy/compose.yaml`, `deploy/.env`.

## Konwencje

- shadcn/ui w `src/components/ui/`, dark mode przez Tailwind `class` + `next-themes`.
- Formularze: `react-hook-form` + `zod`.
- Routing: `react-router-dom`; `src/features/routing/route-config.ts` to źródło prawdy dla etykiet, breadcrumbs, ikon, permisji i `moduleKey`.
- Routing pluginów wymaga: klucza w `PLUGIN_MODULE_KEYS` (`src/config/modules.ts`), wiersza w `system_modules` (migracja) i `moduleKey` w `route-config.ts`.

Jeśli zadanie dotyczy domeny `draws`, deleguj do subagenta `predikta-draws`. Przed zmianami krytycznymi rozważ audyt subagentem `predikta-security-review`.
