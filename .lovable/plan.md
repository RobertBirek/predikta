# Plan: Integracja danych theme v1.1 w /admin/settings/branding

## Cel
Wyświetlić w panelu administracyjnym brandingu pełen zakres danych z motywów WidgetLab v1.1 (typografia, spacing, component overrides, status colors, zIndex, motion), które obecnie są zapisywane w `branding_themes`, ale nie są prezentowane w UI.

## Zakres zmian

### 1. `src/components/admin/BrandingThemeManager.tsx`
- Rozszerzyć typ `Theme` o pola: `typography_json`, `spacing_json`, `overrides_json`, `source`, `source_meta`.
- W zapytaniu `select` pobierać nowe kolumny.
- Dodać **badge źródła** przy każdym motywie:
  - `source === 'widgetlab'` → badge "WidgetLab v1.1" (z `source_meta.schema_version` jeśli dostępne)
  - inne → badge "Manualny"
- W rozwijanym `Collapsible` dodać trzy nowe sekcje (renderowane warunkowo, tylko gdy dane istnieją):
  - **Typografia**: rodziny czcionek (`fontFamily`, `fontFamilyHeading`), rozmiary (`fontSize.*`), wagi (`fontWeight.*`), `lineHeight`, `letterSpacing`. Lista key-value z monospace dla wartości.
  - **Spacing**: grid key-value z wartościami spacing (px/rem).
  - **Overrides komponentów**: pogrupowane po komponencie (button, input, card, dialog, tooltip, badge, …) + osobna sekcja `global` (status colors success/warning/info/overlay z kolorowymi swatch-ami, `zIndex.*`, `motion.duration.*`, `motion.easing.*`, `borderWidthDefault`, `borderStyleDefault`).
- Zaktualizować sygnaturę callbacku:
  ```ts
  onLoadTheme: (
    colorData: Record<string, string | null>,
    borderRadius: string,
    boxShadow: string,
    extras?: { typography: Record<string, unknown>; spacing: Record<string, unknown>; overrides: Record<string, unknown>; source?: string | null; sourceMeta?: Record<string, unknown> }
  ) => void
  ```
  Wywołanie `onLoadTheme` przy "Wczytaj motyw" przekazuje `extras` z aktualnego rekordu.

### 2. `src/pages/admin/settings/BrandingSettingsPage.tsx`
- Dodać lokalny stan `themeExtras` przechowujący ostatnio wczytane `typography_json` / `spacing_json` / `overrides_json` + meta źródła.
- Zaktualizować handler przekazywany do `<BrandingThemeManager onLoadTheme=…>` aby zapisywał `extras` w `themeExtras` (oprócz dotychczasowego stosowania kolorów / radius / shadow).
- Dodać trzy nowe **read-only** karty (renderowane tylko gdy `themeExtras` zawiera niepuste dane), umieszczone pod sekcją kolorów / nad logo:
  1. **Karta "Typografia (z motywu)"** — read-only key-value, opis "Dane z zaimportowanego motywu. Edycja niedostępna w MVP."
  2. **Karta "Spacing (z motywu)"** — read-only grid.
  3. **Karta "Component overrides (z motywu)"** — accordion per komponent + sekcja `global` z status colors, zIndex, motion.
- Rozszerzyć `applyLiveColors()` o aplikację status colors z `themeExtras.overrides.global`:
  - `--success`, `--success-foreground`
  - `--warning`, `--warning-foreground`
  - `--info`, `--info-foreground`
  - `--overlay`
  Tylko dla podglądu w trybie sesji (nie zapisywane do `branding_settings`).
- Brak zmian w schemacie DB — dane pozostają wyłącznie w `branding_themes`.

### 3. Pomocnicze
- Mały helper `formatTokenValue(value: unknown): string` do bezpiecznego renderowania wartości (string | number | obiekt → JSON).
- Komponent `<TokenSwatchOrText />` (lokalny, w `BrandingThemeManager.tsx`) wykrywający czy wartość wygląda na kolor (hex/hsl/rgb) i renderujący swatch + label, w przeciwnym razie tylko tekst.

## Założenia / ograniczenia (zgodne z AGENTS.md)
- **Brak zmian w DB / RLS** — dane już istnieją w `branding_themes`.
- **Brak zmian w `BrandingProvider`** — globalna aplikacja typografii/spacing/overrides poza zakresem (osobny task).
- **Brak zmian w routingu, sidebarze, layoutach.**
- Read-only UI — utrzymujemy wierność wobec źródła WidgetLab (zgodne z poprzednią decyzją w czacie).
- Wszystkie etykiety po polsku.
- Minimalny diff: tylko 2 pliki produkcyjne.

## Definition of Done
- Po wczytaniu motywu v1.1 w `BrandingThemeManager` na stronie `/admin/settings/branding` widoczne są karty Typografia / Spacing / Component overrides z danymi.
- Dla motywów bez extra danych (legacy / manualne) nowe karty się nie renderują (brak pustych stanów-śmieci).
- Status colors z motywu są widoczne w live preview (CSS vars `--success` / `--warning` / `--info` / `--overlay`).
- Badge źródła ("WidgetLab v1.1" / "Manualny") widoczny przy każdym motywie na liście.
- Typecheck przechodzi (`npx tsc --noEmit`).
- Brak regresji w istniejących sekcjach (kolory, radius, shadow, logo, zapis brandingu).

## Pliki do edycji
- `src/components/admin/BrandingThemeManager.tsx`
- `src/pages/admin/settings/BrandingSettingsPage.tsx`
