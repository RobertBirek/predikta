import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BadgeDollarSign } from "lucide-react";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { notify, MSG, LABELS } from "@/features/shared/helpers/messages";
import { useHasPermission } from "@/hooks/useHasPermission";

type AdSettings = {
  id: string;
  is_enabled: boolean;
  adsense_client: string;
  hide_for_entitlement: string;
  landing_injection_interval?: number;
};
type AdPlacement = {
  id: string;
  code: string;
  name: string;
  is_enabled: boolean;
  mode: "adsense" | "custom";
  adsense_slot: string;
  custom_html: string;
};

export default function AdsSettingsPage() {
  const { allowed: canManage } = useHasPermission("ads.manage");

  const [settings, setSettings] = useState<AdSettings | null>(null);
  const [placement, setPlacement] = useState<AdPlacement | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPlacement, setSavingPlacement] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [{ data: s }, { data: p }] = await Promise.all([
      supabase
        .from("ad_settings")
        .select("id, is_enabled, adsense_client, hide_for_entitlement, landing_injection_interval")
        .maybeSingle(),
      supabase
        .from("ad_placements" as never)
        .select("id, code, name, is_enabled, mode, adsense_slot, custom_html")
        .eq("code", "user_bottom")
        .maybeSingle() as unknown as Promise<{ data: AdPlacement | null }>,
    ]);
    setSettings(s && { ...s, landing_injection_interval: s.landing_injection_interval ?? 0 });
    setPlacement(p);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const saveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const { error } = await supabase
        .from("ad_settings" as never)
        .update({
          is_enabled: settings.is_enabled,
          landing_injection_interval: Math.max(0, settings.landing_injection_interval ?? 0),
          adsense_client: settings.adsense_client.trim(),
          hide_for_entitlement: settings.hide_for_entitlement.trim(),
        } as never)
        .eq("id", settings.id);
      if (error) throw error;
      notify.success(MSG.SAVED, "Ustawienia reklam zapisane");
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setSavingSettings(false);
    }
  };

  const savePlacement = async () => {
    if (!placement) return;
    setSavingPlacement(true);
    try {
      const { error } = await supabase
        .from("ad_placements" as never)
        .update({
          is_enabled: placement.is_enabled,
          mode: placement.mode,
          adsense_slot: placement.adsense_slot.trim(),
          custom_html: placement.custom_html,
        } as never)
        .eq("id", placement.id);
      if (error) throw error;
      notify.success(MSG.SAVED, "Placement zapisany");
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setSavingPlacement(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie ustawień reklam" />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BadgeDollarSign className="h-5 w-5" /> Reklamy
          </CardTitle>
          <CardDescription>
            Reklamy w darmowej wersji aplikacji. Widzą je użytkownicy bez aktywnego entitlementu wskazanego poniżej —
            wykupienie planu (moduł Subskrypcje) nadającego ten entitlement wyłącza reklamy.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {settings && (
            <>
              <div className="flex items-center gap-2">
                <Switch
                  id="ads-enabled"
                  checked={settings.is_enabled}
                  disabled={!canManage}
                  onCheckedChange={(v) => setSettings({ ...settings, is_enabled: v })}
                />
                <Label htmlFor="ads-enabled">Reklamy włączone (globalnie)</Label>
              </div>
              <div className="space-y-2">
                <Label>AdSense client ID</Label>
                <Input
                  value={settings.adsense_client}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, adsense_client: e.target.value })}
                  placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                />
                <p className="text-xs text-muted-foreground">
                  Wymagane dla placementów w trybie AdSense. Ładuje oficjalny skrypt Google.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Entitlement wyłączający reklamy</Label>
                <Input
                  value={settings.hide_for_entitlement}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, hide_for_entitlement: e.target.value })}
                  placeholder="no_ads"
                />
                <p className="text-xs text-muted-foreground">
                  Użytkownicy z tym aktywnym entitlementem nie zobaczą reklam. Pozostaw puste, by pokazywać wszystkim.
                </p>
              </div>
              {canManage && (
                <Button onClick={saveSettings} disabled={savingSettings}>
                  {savingSettings ? "Zapisywanie…" : LABELS.save}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Placement: {placement?.name ?? "Baner u dołu"}</CardTitle>
          <CardDescription>Slot reklamowy renderowany na dole obszaru użytkownika.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {placement && (
            <>
              <div className="flex items-center gap-2">
                <Switch
                  id="pl-enabled"
                  checked={placement.is_enabled}
                  disabled={!canManage}
                  onCheckedChange={(v) => setPlacement({ ...placement, is_enabled: v })}
                />
                <Label htmlFor="pl-enabled">Placement aktywny</Label>
              </div>
              <div className="space-y-2">
                <Label>Tryb</Label>
                <Select
                  value={placement.mode}
                  disabled={!canManage}
                  onValueChange={(v) => setPlacement({ ...placement, mode: v as "adsense" | "custom" })}
                >
                  <SelectTrigger className="w-[220px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="adsense">Google AdSense</SelectItem>
                    <SelectItem value="custom">Kod własny (HTML/JS)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {placement.mode === "adsense" ? (
                <div className="space-y-2">
                  <Label>AdSense slot ID</Label>
                  <Input
                    value={placement.adsense_slot}
                    disabled={!canManage}
                    onChange={(e) => setPlacement({ ...placement, adsense_slot: e.target.value })}
                    placeholder="data-ad-slot, np. 1234567890"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Kod reklamy (HTML/JS)</Label>
                  <Textarea
                    rows={6}
                    value={placement.custom_html}
                    disabled={!canManage}
                    onChange={(e) => setPlacement({ ...placement, custom_html: e.target.value })}
                    placeholder="<!-- wklej kod reklamy -->"
                    className="font-mono text-xs"
                  />
                  <p className="text-xs text-muted-foreground">
                    Kod jest wstrzykiwany na stronę (ze skryptami). Wklejaj wyłącznie zaufane źródła.
                  </p>
                </div>
              )}
              {canManage && (
                <Button onClick={savePlacement} disabled={savingPlacement}>
                  {savingPlacement ? "Zapisywanie…" : LABELS.save}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reklamy na stronie głównej</CardTitle>
          <CardDescription>Automatyczne wstawianie bloku reklamowego między sekcjami landing page.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {settings && (
            <>
              <div className="space-y-2">
                <Label>Wstawiaj reklamę co N sekcji</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  value={settings.landing_injection_interval ?? 0}
                  disabled={!canManage}
                  onChange={(e) =>
                    setSettings({ ...settings, landing_injection_interval: parseInt(e.target.value) || 0 })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  0 = wyłączone. Wartość 3 = reklama pojawi się co 3 sekcje.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Placement</Label>
                <Select value="landing_section_ad" disabled>
                  <SelectTrigger className="w-[220px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="landing_section_ad">Reklama w sekcjach strony</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Placement <code>landing_section_ad</code> — skonfiguruj jego tryb i slot w tabeli{" "}
                  <em>ad_placements</em>.
                </p>
              </div>
              {canManage && (
                <Button onClick={saveSettings} disabled={savingSettings}>
                  {savingSettings ? "Zapisywanie…" : LABELS.save}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
