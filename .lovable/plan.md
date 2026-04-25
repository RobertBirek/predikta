# Integracja WidgetLab Themes (MVP — tylko import)

## Decyzje
- Tylko import (kolory + radius + shadow), bez eksportu, bez migracji DB
- Mapowanie light/dark: dialog pyta użytkownika przy każdym imporcie (light / dark / oba)
- Osobna zakładka `/admin/settings/widgetlab`

## Pliki do utworzenia/edycji

### Codex (logika)
1. **`src/lib/widgetlabThemeMapper.ts`** — schemat zod `WidgetLabThemeSchema` (schema_version "1.0", name, slug, theme_type enum, tokens.colors record hex z wymaganym primary+background, opcjonalne typography/spacing/borders/shadows/radius/componentOverrides/custom_css). Funkcja `mapWidgetLabToBrandingTheme(parsed, target: "light" | "dark" | "both")` zwracająca `{ tokens_json, border_radius, box_shadow, ignored_fields[] }` z mapowaniem semantycznych tokenów WidgetLab na pola CAP (primary, secondary, background, foreground, muted, accent, border, destructive → odpowiednie *_color / dark_*_color w branding_themes).
2. **`src/lib/widgetlabThemeApi.ts`** — `importWidgetLabTheme(parsed, target, options)`: INSERT do `branding_themes` z auto-suffix nazwy gdy kolizja, audit log via `log_audit_event('branding_theme.imported', 'branding_themes', id, { source: 'widgetlab', target_mode })`.

### Lovable (UI)
3. **`src/pages/admin/settings/WidgetLabSettingsPage.tsx`** — nowa strona z sekcjami:
   - "O integracji" (krótki opis formatu)
   - "Importuj motyw" — file input (.json) + textarea (paste) z limitem 100KB
   - Po wybraniu pliku: walidacja zod, preview kolorów (mini-grid swatch), lista zignorowanych pól (Alert variant warning), RadioGroup target mode (light / dark / oba), ConfirmDialog przed zapisem
4. **`src/App.tsx`** — route `/admin/settings/widgetlab` w `AdminSettingsLayout`
5. **`src/pages/admin/settings/AdminSettingsLayout.tsx`** — wpis "WidgetLab" w `SETTINGS_SECTIONS` (group: 'Integracje', ikona Puzzle/Boxes)
6. **`src/features/routing/route-config.ts`** — entry dla nowej trasy (jeśli używane do menu/breadcrumbs)

### Codex (testy)
7. **`src/test/branding/widgetlabImport.test.ts`** — 7 testów: walidacja zod (brak schema_version, błędne hex, brak primary), mapowanie light/dark/both, lista ignored_fields, parsowanie załączonych plików (`calm-data-lab-import-1776668442102-19.json`, `theme-template.json`).

### Codex (docs)
8. **`DOMAIN_MODEL.md`** — wzmianka o `branding_theme.imported` event
9. **`API.md`** — wpis w sekcji branding

## Bezpieczeństwo
- Walidacja zod (regex hex, długości, enum theme_type)
- RLS na `branding_themes` już istnieje (`is_admin(auth.uid())`)
- `custom_css` z WidgetLab IGNOROWANY w MVP (etap 2)
- Audit log dla każdego importu
- Limit 100KB pliku JSON (anty-DoS)
- Wszystko po stronie klienta + bezpośredni INSERT przez Supabase z RLS

## Granice AGENTS.md
- Nie zmienia `BrandingSettingsPage` ani `BrandingThemeManager` (chronione UI)
- Nie modyfikuje struktury `branding_themes` (brak migracji DB)
- Nie wpływa na flow setup wizard / branding aktywny
- Dodaje nową zakładkę w istniejącym `AdminSettingsLayout` zgodnie z istniejącym wzorcem

## Definition of Done
- Walidacja zod działa (test odrzuca błędne pliki)
- Załączone pliki WidgetLab parsują się i mapują poprawnie
- Audit log `branding_theme.imported` powstaje
- Typecheck + lint + test pass
- Nowa zakładka widoczna w `/admin/settings/widgetlab`
- Po imporcie motyw widoczny na liście w `BrandingThemeManager` (bez modyfikacji tego komponentu)
