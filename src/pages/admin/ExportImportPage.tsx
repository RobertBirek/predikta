import { useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Download, Upload, Loader2 } from "lucide-react";
import { notify } from "@/features/shared/helpers/messages";

type ExportData = {
  landing_sections: Tables<"landing_sections">[];
  landing_menu: Tables<"landing_menu">[];
  seo_settings: Tables<"seo_settings">[];
  analytics_settings: Tables<"analytics_settings"> | null;
  cookie_consent_settings: Tables<"cookie_consent_settings"> | null;
};

export default function ExportImportPage() {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [json, setJson] = useState("");

  const handleExport = async () => {
    setExporting(true);
    try {
      const [sections, menu, seo, analytics, cookies] = await Promise.all([
        supabase
          .from("landing_sections")
          .select("*")
          .then((r) => r.data ?? []),
        supabase
          .from("landing_menu")
          .select("*")
          .then((r) => r.data ?? []),
        supabase
          .from("seo_settings")
          .select("*")
          .then((r) => r.data ?? []),
        supabase
          .from("analytics_settings")
          .select("*")
          .single()
          .then((r) => r.data ?? null),
        supabase
          .from("cookie_consent_settings")
          .select("*")
          .single()
          .then((r) => r.data ?? null),
      ]);

      const data: ExportData = {
        landing_sections: sections,
        landing_menu: menu,
        seo_settings: seo,
        analytics_settings: analytics,
        cookie_consent_settings: cookies,
      };
      const str = JSON.stringify(data, null, 2);
      setJson(str);

      const blob = new Blob([str], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `landing-config-${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify.success("Konfiguracja wyeksportowana");
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async () => {
    if (!json.trim()) return;
    setImporting(true);
    try {
      const data: ExportData = JSON.parse(json);

      if (data.landing_sections?.length) {
        await supabase
          .from("landing_sections")
          .upsert(
            data.landing_sections.map(
              ({ component_code: _component_code, password_hash: _password_hash, ...section }) => section,
            ),
          );
      }
      if (data.landing_menu?.length) {
        await supabase.from("landing_menu").upsert(data.landing_menu);
      }
      if (data.seo_settings?.length) {
        await supabase.from("seo_settings").upsert(data.seo_settings);
      }
      if (data.analytics_settings) {
        await supabase.from("analytics_settings").upsert({ ...data.analytics_settings, id: true });
      }
      if (data.cookie_consent_settings) {
        await supabase.from("cookie_consent_settings").upsert({ ...data.cookie_consent_settings, id: true });
      }

      notify.success("Konfiguracja zaimportowana");
    } catch {
      notify.error("Nieprawidłowy format JSON");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Export / Import"
        description="Eksportuj i importuj konfigurację strony (sekcje, menu, SEO, analityka)"
      />
      <SettingsSection title="Eksport">
        <Button onClick={handleExport} disabled={exporting}>
          {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
          Pobierz JSON
        </Button>
      </SettingsSection>
      <SettingsSection title="Import">
        <Textarea
          value={json}
          onChange={(e) => setJson(e.target.value)}
          rows={10}
          className="font-mono text-xs"
          placeholder="Wklej JSON z eksportu..."
        />
        <div className="mt-4">
          <Button onClick={handleImport} disabled={importing || !json.trim()}>
            {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            Importuj
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}
