import { useBrandingSettings } from "@/hooks/useBrandingSettings";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Save, AlertTriangle } from "lucide-react";
import GeneralTab from "@/components/admin/branding/GeneralTab";
import ColorsTab from "@/components/admin/branding/ColorsTab";
import LogosTab from "@/components/admin/branding/LogosTab";
import ThemesTab from "@/components/admin/branding/ThemesTab";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";

export default function BrandingSettingsPage() {
  const {
    loading, saving, branding, confirmSave,
    setConfirmSave, handleSave, executeSave, update,
    themeExtras, setThemeExtras, loadTheme,
  } = useBrandingSettings();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">Ogólne</TabsTrigger>
          <TabsTrigger value="colors">Kolory</TabsTrigger>
          <TabsTrigger value="logos">Logotypy</TabsTrigger>
          <TabsTrigger value="themes">Motywy</TabsTrigger>
          <TabsTrigger value="history">Historia</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <GeneralTab branding={branding} onUpdate={update} />
        </TabsContent>

        <TabsContent value="colors">
          <ColorsTab branding={branding} onUpdate={update} />
        </TabsContent>

        <TabsContent value="logos">
          <LogosTab branding={branding} onUpdate={update} />
        </TabsContent>

        <TabsContent value="themes">
          <ThemesTab
            branding={branding}
            themeExtras={themeExtras}
            onLoadTheme={loadTheme}
            onThemeExtrasChange={setThemeExtras}
          />
        </TabsContent>

        <TabsContent value="history" className="mt-6">
          <SettingsHistoryList
            domain="branding_settings"
            title="Historia zmian brandingu"
            description="Ostatnie modyfikacje kolorów, logotypów i motywu."
          />
        </TabsContent>
      </Tabs>

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Zapis brandingu zmieni wygląd aplikacji</p>
            <p className="text-xs mt-0.5 opacity-80">Zmiany kolorów, logotypów i motywu wpłyną na wygląd aplikacji dla wszystkich użytkowników natychmiast po zapisie.</p>
          </div>
        </div>
      </div>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz branding
      </Button>

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Zapisać zmiany brandingu?"
        description="Zmiany kolorów, logotypów i motywu zostaną zastosowane globalnie dla wszystkich użytkowników."
        confirmLabel="Zapisz branding"
        confirmVariant="default"
        loading={saving}
        onConfirm={executeSave}
      />
    </div>
  );
}
