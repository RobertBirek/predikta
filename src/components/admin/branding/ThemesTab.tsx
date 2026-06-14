import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import BrandingThemeManager, { type ThemeExtras } from "@/components/admin/BrandingThemeManager";
import { ReadonlyTokenList, ReadonlyOverrides } from "./utils";
import type { BrandingRow } from "@/hooks/useBrandingSettings";

export default function ThemesTab({
  branding,
  themeExtras,
  onLoadTheme,
  onThemeExtrasChange,
}: {
  branding: BrandingRow | null;
  themeExtras: ThemeExtras | null;
  onLoadTheme: (colorData: Record<string, string | null>, borderRadius: string, boxShadow: string) => void;
  onThemeExtrasChange: (extras: ThemeExtras | null) => void;
}) {
  return (
    <div className="mt-6 space-y-6">
      <BrandingThemeManager
        branding={branding as unknown as Record<string, string | null>}
        onLoadTheme={(colorData, borderRadius, boxShadow, extras) => {
          onLoadTheme(colorData, borderRadius, boxShadow);
          if (extras) {
            const hasAny =
              Object.keys(extras.typography).length > 0 ||
              Object.keys(extras.spacing).length > 0 ||
              Object.keys(extras.overrides).length > 0;
            onThemeExtrasChange(hasAny ? extras : null);
          } else {
            onThemeExtrasChange(null);
          }
        }}
      />

      {themeExtras && Object.keys(themeExtras.typography).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Typografia (z motywu)</CardTitle>
            <CardDescription>
              Dane z zaimportowanego motywu. Edycja niedostępna w MVP — wartości zostaną zachowane w rekordzie motywu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ReadonlyTokenList data={themeExtras.typography} />
          </CardContent>
        </Card>
      )}

      {themeExtras && Object.keys(themeExtras.spacing).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Spacing (z motywu)</CardTitle>
            <CardDescription>Skala odstępów z motywu (read-only).</CardDescription>
          </CardHeader>
          <CardContent>
            <ReadonlyTokenList data={themeExtras.spacing} />
          </CardContent>
        </Card>
      )}

      {themeExtras && Object.keys(themeExtras.overrides).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Component overrides (z motywu)</CardTitle>
            <CardDescription>
              Status colors, zIndex, motion oraz nadpisania per komponent. Status colors widoczne w podglądzie aplikacji.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ReadonlyOverrides data={themeExtras.overrides} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
