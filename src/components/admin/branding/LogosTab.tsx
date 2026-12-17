import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye, Sun, Moon } from "lucide-react";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";
import type { BrandingRow } from "@/hooks/useBrandingSettings";
import {
  LIGHT_LOGO_FIELDS,
  DARK_LOGO_FIELDS,
  COMMON_LOGO_FIELDS,
  LOGO_PREVIEW_TRANSFORMS,
} from "@/hooks/useBrandingSettings";
import LogoUploadField from "./LogoUploadField";

export default function LogosTab({
  branding,
  onUpdate,
}: {
  branding: BrandingRow | null;
  onUpdate: (field: string, value: string) => void;
}) {
  return (
    <div className="mt-6">
      <Card>
        <CardHeader>
          <CardTitle>Logotypy</CardTitle>
          <CardDescription>Prześlij pliki lub wklej URL-e do logotypów</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Tabs defaultValue="light">
            <TabsList>
              <TabsTrigger value="light" className="gap-1.5">
                <Sun className="h-3.5 w-3.5" /> Light
              </TabsTrigger>
              <TabsTrigger value="dark" className="gap-1.5">
                <Moon className="h-3.5 w-3.5" /> Dark
              </TabsTrigger>
            </TabsList>
            <TabsContent value="light" className="mt-4 space-y-6">
              {LIGHT_LOGO_FIELDS.map(({ field, label, hint }) => (
                <LogoUploadField
                  key={field}
                  field={field}
                  label={label}
                  hint={hint}
                  value={branding?.[field] || ""}
                  onUploaded={(url) => onUpdate(field, url)}
                  onClear={() => onUpdate(field, "")}
                  onUrlChange={(url) => onUpdate(field, url)}
                />
              ))}
            </TabsContent>
            <TabsContent value="dark" className="mt-4 space-y-6">
              {DARK_LOGO_FIELDS.map(({ field, label, hint }) => (
                <LogoUploadField
                  key={field}
                  field={field}
                  label={label}
                  hint={hint}
                  value={branding?.[field] || ""}
                  onUploaded={(url) => onUpdate(field, url)}
                  onClear={() => onUpdate(field, "")}
                  onUrlChange={(url) => onUpdate(field, url)}
                />
              ))}
            </TabsContent>
          </Tabs>

          <div className="border-t pt-6">
            {COMMON_LOGO_FIELDS.map(({ field, label, hint }) => (
              <LogoUploadField
                key={field}
                field={field}
                label={label}
                hint={hint}
                value={branding?.[field] || ""}
                onUploaded={(url) => onUpdate(field, url)}
                onClear={() => onUpdate(field, "")}
                onUrlChange={(url) => onUpdate(field, url)}
              />
            ))}
          </div>

          <div className="border-t pt-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Eye className="h-4 w-4" />
              Podgląd logotypów w kontekście
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="rounded-lg border overflow-hidden">
                <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">Sidebar</div>
                <div
                  className="p-3 flex items-center gap-2"
                  style={{ backgroundColor: "hsl(var(--sidebar-background))" }}
                >
                  {branding?.logo_square_url && (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_square_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_square_url,
                        ) ?? branding.logo_square_url
                      }
                      alt="Logo"
                      className="h-8 w-8 rounded object-contain"
                      loading="lazy"
                    />
                  )}
                  <span className="text-sm font-semibold" style={{ color: "hsl(var(--sidebar-foreground))" }}>
                    {branding?.app_name || "Predikta"}
                  </span>
                </div>
                <div className="p-3 flex items-center gap-2 bg-zinc-900">
                  {branding?.logo_dark_square_url && (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_dark_square_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_dark_square_url,
                        ) ?? branding.logo_dark_square_url
                      }
                      alt="Logo dark"
                      className="h-8 w-8 rounded object-contain"
                      loading="lazy"
                    />
                  )}
                  <span className="text-sm font-semibold text-zinc-100">{branding?.app_name || "Predikta"}</span>
                </div>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">
                  Strona logowania
                </div>
                <div className="p-4 flex flex-col items-center gap-2 bg-background">
                  {branding?.logo_horizontal_url ? (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_horizontal_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_horizontal_url,
                        ) ?? branding.logo_horizontal_url
                      }
                      alt="Logo"
                      className="h-8 object-contain"
                      loading="lazy"
                    />
                  ) : branding?.logo_square_url ? (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_square_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_square_url,
                        ) ?? branding.logo_square_url
                      }
                      alt="Logo"
                      className="h-10 w-10 object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded bg-primary/10 flex items-center justify-center text-primary font-bold text-lg">
                      S
                    </div>
                  )}
                  <span className="text-xs text-muted-foreground">Zaloguj się do konta</span>
                </div>
                <div className="p-4 flex flex-col items-center gap-2 bg-zinc-900">
                  {branding?.logo_dark_url ? (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_dark_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_dark_url,
                        ) ?? branding.logo_dark_url
                      }
                      alt="Logo dark"
                      className="h-8 object-contain"
                      loading="lazy"
                    />
                  ) : branding?.logo_dark_square_url ? (
                    <img
                      src={
                        getTransformedStorageUrlFromPublicUrl(
                          branding.logo_dark_square_url,
                          LOGO_PREVIEW_TRANSFORMS.logo_dark_square_url,
                        ) ?? branding.logo_dark_square_url
                      }
                      alt="Logo dark"
                      className="h-10 w-10 object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded bg-white/10 flex items-center justify-center text-white font-bold text-lg">
                      S
                    </div>
                  )}
                  <span className="text-xs text-zinc-400">Zaloguj się do konta</span>
                </div>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">
                  Favicon / Tab
                </div>
                <div className="p-4 flex flex-col items-center gap-3">
                  <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-1.5">
                    {branding?.favicon_url ? (
                      <img
                        src={
                          getTransformedStorageUrlFromPublicUrl(
                            branding.favicon_url,
                            LOGO_PREVIEW_TRANSFORMS.favicon_url,
                          ) ?? branding.favicon_url
                        }
                        alt="Favicon"
                        className="h-4 w-4 object-contain"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-4 w-4 rounded-sm bg-primary/20" />
                    )}
                    <span className="text-xs truncate max-w-[80px]">{branding?.app_name || "Predikta"}</span>
                    <span className="text-xs text-muted-foreground ml-1">×</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground">Symulacja zakładki przeglądarki</span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
