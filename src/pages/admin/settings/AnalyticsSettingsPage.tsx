import { useEffect, useState } from "react";
import { BarChart3, Loader2, Save, Tag } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { isValidGtmContainerId, normalizeGtmContainerId } from "@/lib/analytics";

const ANALYTICS_KEYS = ["analytics.gtm_enabled", "analytics.gtm_container_id"] as const;

type AnalyticsForm = {
  enabled: boolean;
  containerId: string;
};

function readSettingValue(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  return "";
}

export default function AnalyticsSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<AnalyticsForm>({ enabled: false, containerId: "" });

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      const { data, error } = await supabase
        .from("app_settings")
        .select("key,value")
        .in("key", ANALYTICS_KEYS as unknown as string[]);

      if (!active) return;

      if (error) {
        notify.error(MSG.LOAD_ERROR, error.message);
        setLoading(false);
        return;
      }

      const settings = new Map((data ?? []).map((row) => [row.key, readSettingValue(row.value)]));
      setForm({
        enabled: settings.get("analytics.gtm_enabled") === true,
        containerId: typeof settings.get("analytics.gtm_container_id") === "string"
          ? String(settings.get("analytics.gtm_container_id"))
          : "",
      });
      setLoading(false);
    }

    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave() {
    const normalizedContainerId = normalizeGtmContainerId(form.containerId);
    if (form.enabled && !isValidGtmContainerId(normalizedContainerId)) {
      notify.error("Nieprawidłowy identyfikator GTM", "Podaj identyfikator w formacie GTM-XXXXXXX.");
      return;
    }

    setSaving(true);
    try {
      const rows = [
        {
          key: "analytics.gtm_enabled",
          value: form.enabled,
          description: "Google Tag Manager integration enabled",
        },
        {
          key: "analytics.gtm_container_id",
          value: normalizedContainerId,
          description: "Google Tag Manager container ID",
        },
      ];

      const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
      if (error) throw error;
      setForm((current) => ({ ...current, containerId: normalizedContainerId }));
      notify.success(MSG.SAVED);
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <LoadingState title="Ładowanie ustawień analityki" />;
  }

  const containerError = form.enabled && !isValidGtmContainerId(form.containerId)
    ? "Wymagany format: GTM-XXXXXXX."
    : undefined;

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Google Tag Manager"
        description="Kontener GTM może uruchamiać tagi Google Analytics i inne tagi skonfigurowane po stronie Google."
      >
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-2 text-sm font-medium">
              <Tag className="h-4 w-4" />
              Włącz kontener GTM
            </p>
            <p className="text-xs text-muted-foreground">
              Skrypt zostanie załadowany publicznie po starcie aplikacji.
            </p>
          </div>
          <Switch
            id="gtm-enabled"
            checked={form.enabled}
            onCheckedChange={(enabled) => setForm((current) => ({ ...current, enabled }))}
          />
        </div>

        <SettingsField
          id="gtm-container-id"
          label="Container ID"
          hint="Przykład: GTM-ABC1234."
          error={containerError}
        >
          <Input
            id="gtm-container-id"
            value={form.containerId}
            onChange={(event) => setForm((current) => ({ ...current, containerId: event.target.value }))}
            placeholder="GTM-ABC1234"
            className="font-mono"
          />
        </SettingsField>

        <Alert>
          <BarChart3 className="h-4 w-4" />
          <AlertTitle>Google Analytics konfiguruj w GTM</AlertTitle>
          <AlertDescription>
            Ta integracja ładuje wyłącznie kontener Tag Managera. Tagi GA4, reguły i dodatkowe zdarzenia skonfiguruj w Google Tag Managerze.
          </AlertDescription>
        </Alert>

        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Zapisz ustawienia
        </Button>
      </SettingsSection>

      <SettingsHistoryList
        domain="app_settings"
        keys={[...ANALYTICS_KEYS]}
        title="Historia zmian analityki"
      />
    </div>
  );
}
