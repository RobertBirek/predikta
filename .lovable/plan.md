
# WidgetLab Etap 2 — Pełen model importu

## Decyzje zatwierdzone
- Custom CSS pominięty (nie zapisywany, nie aplikowany)
- Brak aktywacji brandingu z poziomu WidgetLabSettingsPage (tylko import jako motyw)
- Whitelist komponentów: button, card, input, dialog, tooltip, badge, select, popover, dropdown × borderRadius/boxShadow/padding/fontSize
- Klucze bez odpowiednika w CAP (`card`, `popover`, `ring`, `*-foreground`) → `ignored_fields` z opisem
- `theme_type: "paired"` z `tokens.dark.colors` → auto-fill obu palet (bez RadioGroup)
- `fontWeight` zachowany jako string

## Migracja DB (Codex)
**Plik:** `supabase/migrations/<timestamp>_widgetlab_extended_branding_themes.sql`

```sql
ALTER TABLE public.branding_themes
  ADD COLUMN typography_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN spacing_json    jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN overrides_json  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN source          text,
  ADD COLUMN source_meta     jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.branding_themes.typography_json IS 'Font families/sizes/weights/line heights (WidgetLab tokens.typography subset, normalized)';
COMMENT ON COLUMN public.branding_themes.spacing_json IS 'Spacing scale (WidgetLab tokens.spacing subset)';
COMMENT ON COLUMN public.branding_themes.overrides_json IS 'Per-component overrides (whitelist) — borderRadius/boxShadow/padding/fontSize';
COMMENT ON COLUMN public.branding_themes.source IS 'Source of theme: widgetlab | manual | seed';
COMMENT ON COLUMN public.branding_themes.source_meta IS 'Metadata: original_slug, schema_version, target_mode, imported_at';
```

RLS bez zmian — istniejące polityki (admin INSERT/ALL, authenticated SELECT) pokrywają nowe kolumny.

## Logika (Codex)

### `src/lib/widgetlabThemeMapper.ts` — rozszerzenie

**Schema (zod):**
- `theme_type: z.enum(["light", "dark", "custom", "paired"])`
- `tokens.dark: z.object({ colors: colorsSchema }).optional()` (NEW)
- `tokens.borders: z.object({ color: hexColor.optional(), width: z.string().max(50).optional() }).optional()` (NEW, semantyczne)
- `tokens.typography` akceptuje **oba kształty**: zagnieżdżony (`{ fontFamily: { sans: "..." } }`) i płaski (`{ fontFamily: "...", fontFamilyMono: "..." }`)
- `tokens.spacing: z.record(z.string(), z.string()).optional()`
- `tokens.componentOverrides: z.record(z.string(), z.record(z.string(), z.string())).optional()`

**Whitelist:**
```typescript
const ALLOWED_COMPONENTS = new Set([
  "button","card","input","dialog","tooltip","badge","select","popover","dropdown"
]);
const ALLOWED_PROPS = new Set(["borderRadius","boxShadow","padding","fontSize"]);
```

**Nowe funkcje:**
- `mapTypography(typo)` — normalizuje płaski WidgetLab format do `{ fontFamily: { sans, mono }, fontSize: { base, sm, lg }, fontWeight: { normal, bold }, lineHeight: { base } }`
- `mapSpacing(spacing)` — kopia 1:1 (limit kluczy + walidacja długości wartości)
- `mapOverrides(overrides)` — filtruje przez whitelist, loguje pominięte do `ignored_fields` (np. `tokens.componentOverrides.navbar`, `tokens.componentOverrides.button.color`)
- `mapBorders(borders)` — `tokens.borders.color` jako fallback dla `border_color` jeśli brak `tokens.colors.border`; `tokens.borders.width` → `overrides_json.global.borderWidth`

**Tryb `paired`:**
- Gdy `theme_type === "paired"` AND `tokens.dark?.colors` → automatycznie wypełnia light (z `tokens.colors`) i dark (z `tokens.dark.colors`); pole `target` ignorowane
- Gdy `paired` bez `tokens.dark` → fallback do dialogowego target (light/dark/both)

**Rozszerzony `MapResult`:**
```typescript
export interface MapResult {
  name: string;
  description: string;
  tokens_json: Record<string, string>;
  border_radius: string | null;
  box_shadow: string | null;
  typography_json: Record<string, unknown>;     // NEW
  spacing_json: Record<string, string>;          // NEW
  overrides_json: Record<string, Record<string, string>>;  // NEW
  source_meta: {                                 // NEW
    schema_version: string;
    original_slug: string;
    original_name: string;
    theme_type: string;
    target_mode: ImportTargetMode | "paired-auto";
    imported_at: string;
  };
  ignored_fields: string[];
  has_extended_data: boolean;
  is_paired_auto: boolean;                       // NEW (do UI)
}
```

`custom_css` zawsze trafia do `ignored_fields` z opisem "Custom CSS nie jest importowany w tej wersji".

### `src/lib/widgetlabThemeApi.ts` — rozszerzenie

`insertPayload` rozszerzony o `typography_json`, `spacing_json`, `overrides_json`, `source: "widgetlab"`, `source_meta`. Audit log `_details` rozszerzony o `has_typography`, `has_spacing`, `has_overrides`, `is_paired_auto`.

### `defaultTargetMode` — rozszerzenie
- `paired` z dark → zwraca `"both"` z flagą `auto: true` (lub nowy literal `"paired-auto"` w MapResult.source_meta)
- pozostałe bez zmian

## UI (Lovable)

### `src/pages/admin/settings/WidgetLabSettingsPage.tsx`

**Adaptacja RadioGroup:**
- Gdy `parsed.theme_type === "paired"` AND `parsed.tokens.dark?.colors` → ukryj RadioGroup, pokaż info Alert: "Motyw zawiera osobne palety light i dark — zostaną zaimportowane razem"
- W pozostałych przypadkach RadioGroup jak w Etapie 1

**Nowe sekcje preview** (poniżej tabeli kolorów, przed listą zignorowanych):

1. **"Typografia"** (jeśli `typography_json` niepuste):
   - Tabela rodzin fontów (sans/mono)
   - Tabela skali (base/sm/lg)
   - Wagi i line-height

2. **"Skala odstępów"** (jeśli `spacing_json` niepuste):
   - Lista par + wizualne paski proporcjonalne

3. **"Nadpisania komponentów"** (jeśli `overrides_json` niepuste):
   - Accordion per komponent, lista properties wewnątrz
   - Badge "filtered" gdy WidgetLab zawierał komponenty/properties spoza whitelist (info pochodzi z `ignored_fields`)

4. **Dla `paired` z dwiema paletami** — Tabs (Light / Dark) nad tabelą kolorów, by pokazać oba zestawy w preview

**Bez zmian:** ConfirmDialog, flow potwierdzenia, file upload, parsing, limity.

## Runtime brandingu — bez zmian

`BrandingContext.tsx`, `BrandingThemeManager.tsx`, `BrandingSettingsPage.tsx` **nie są modyfikowane**. Pola `typography_json`/`spacing_json`/`overrides_json` zapisywane do DB ale nie aplikowane do CSS w Etapie 2 (planowane Etap 3 — wymaga zgody Lovable).

## Testy (Codex)

Rozszerzenie `src/test/branding/widgetlabImport.test.ts`:
- T-31a: Mapper kopiuje `typography_json` z formatu zagnieżdżonego
- T-31b: Mapper normalizuje płaski format typography do wspólnego kształtu
- T-31c: Mapper kopiuje `spacing_json`
- T-31d: Whitelist filtruje komponenty spoza listy (`navbar` → ignored)
- T-31e: Whitelist filtruje properties spoza listy (`button.color` → ignored)
- T-31f: `source_meta` zawiera schema_version, slug, name, theme_type, target_mode, imported_at
- T-31g: `custom_css` zawsze w `ignored_fields`
- T-31h: API zapisuje wszystkie nowe pola (mock supabase)
- T-31i: `theme_type=paired` + `tokens.dark.colors` → light z colors, dark z dark.colors, `is_paired_auto=true`
- T-31j: `theme_type=paired` bez `tokens.dark` → fallback do trybu wybranego przez użytkownika
- T-31k: Klucze `card`/`popover`/`ring` w `ignored_fields` z opisem
- T-31l: `tokens.borders.color` używane jako fallback dla `border_color` gdy brak `tokens.colors.border`
- T-31m: `tokens.borders.width` zapisywane w `overrides_json.global.borderWidth`
- T-31n: Plik `calm-data-lab-paired-1777105225838.json` parsuje się i mapuje obie palety bez błędów

## Bezpieczeństwo
- Walidacja zod dla wszystkich nowych sekcji (limity długości stringów: max 200 fontFamily, max 500 boxShadow, max 50 spacing values)
- Whitelist komponentów + properties — wszystko spoza → `ignored_fields`
- `custom_css` świadomie pominięty (brak ryzyka injection)
- RLS bez zmian (admin-only INSERT)
- Limit pliku JSON 100KB zachowany
- Audit log z flagami sekcji

## Dokumentacja (Codex)
- `DB_SCHEMA.md` — nowe kolumny + opis whitelist
- `API.md` — rozszerzony event `branding_theme.imported`
- `CHANGELOG.md` — wpis Etap 2
- `mem://features/widgetlab-integration` — aktualizacja zakresu

## Pliki

**Nowe:**
- `supabase/migrations/<timestamp>_widgetlab_extended_branding_themes.sql`

**Modyfikowane:**
- `src/lib/widgetlabThemeMapper.ts`
- `src/lib/widgetlabThemeApi.ts`
- `src/pages/admin/settings/WidgetLabSettingsPage.tsx`
- `src/test/branding/widgetlabImport.test.ts`
- `DB_SCHEMA.md`, `API.md`, `CHANGELOG.md`
- `.lovable/memory/index.md` + `mem://features/widgetlab-integration`

**Bez zmian (chronione):**
- `src/contexts/BrandingContext.tsx`
- `src/components/admin/BrandingThemeManager.tsx`
- `src/pages/admin/settings/BrandingSettingsPage.tsx`
- Routing, layout, navigation (już ustawione w Etapie 1)

## Kompatybilność wsteczna
- Istniejące motywy `branding_themes` → defaulty `'{}'::jsonb` → bezpieczne
- Motywy z Etapu 1 (sam `tokens_json`) działają nadal
- `BrandingThemeManager.loadTheme` bez aktualizacji (czyta tylko `tokens_json`)
