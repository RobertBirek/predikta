# Admincore WidgetLab Section & Page Integration

## Scope

Dokończenie integracji sekcji i stron z WidgetLab w panelu admincore — 3 zmiany.

## 1. CHECK constraint dla `page`

`ui_component_assets.source_type` akceptuje `widget, theme, font, icon, section` ale nie `page`. Import strony pada na upsercie.

**Plik:** `supabase/migrations/20260616150000_add_page_to_ui_component_assets.sql`

```sql
ALTER TABLE ui_component_assets
  DROP CONSTRAINT IF EXISTS ui_component_assets_source_type_check,
  ADD CONSTRAINT ui_component_assets_source_type_check
    CHECK (source_type IN ('widget', 'theme', 'font', 'icon', 'section', 'page'));
```

## 2. Przycisk "Zastosuj sekcję" w bibliotece

W `WidgetLabLibraryPage.tsx`, dla assetów `source_type === 'section'`, dodać przycisk analogiczny do "Zastosuj stronę".

**Flow:**
1. Konwersja `ImportedWidgetLabAsset` → `WidgetLabExportedAsset` (helper `importedSectionToExportedAsset` w `widgetlabAssetsApi.ts`, wzorowany na `importedThemeToExportedAsset`)
2. Mapowanie przez `mapWidgetLabSectionToTemplate`
3. Upsert do `landing_section_templates` po `source_widgetlab_asset_id` (unikalny indeks istnieje)

**Zachowanie:** Upsert — nadpisuje istniejący template jeśli już zaimportowany. Pozwala na re-aplikację po zmianach.

**UI:** Przycisk w dialogu szczegółów, obok "Aktualizuj", tylko dla `source_type === 'section'`.

**Pliki:**
- `src/pages/admin/settings/WidgetLabLibraryPage.tsx` — przycisk + handler
- `src/lib/widgetlabAssetsApi.ts` — helper konwersji
- `src/lib/widgetlabSectionTemplateMapper.ts` — weryfikacja, czy mapper gotowy (już tak)

## 3. Weryfikacja "Aktualizuj" dla sekcji/stron

Istniejący przycisk "Aktualizuj" → `handleReimport` → `importWidgetLabAsset` działa dla wszystkich typów przez ogólną ścieżkę EF. Po fixie CHECK constraintu (pkt 1) zadziała też dla `page`. Nie wymaga zmian w kodzie — tylko weryfikacja po zastosowaniu migracji.
