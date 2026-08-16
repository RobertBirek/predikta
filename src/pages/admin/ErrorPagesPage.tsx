import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchErrorPages, saveErrorPage, type ErrorPageData } from "@/features/error-pages/api";
import { notify } from "@/features/shared/helpers/messages";

export default function ErrorPagesPage() {
  const [pages, setPages] = useState<Record<string, ErrorPageData>>({});
  const [activeCode, setActiveCode] = useState("404");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchErrorPages().then((list) => {
      const map: Record<string, ErrorPageData> = {};
      list.forEach((p) => {
        map[p.error_code] = {
          id: p.id,
          error_code: p.error_code,
          headline: p.headline ?? "",
          description: p.description ?? "",
          button_text: p.button_text ?? "",
          button_link: p.button_link ?? "",
          background_color: p.background_color ?? "",
        };
      });
      setPages(map);
    });
  }, []);

  const p = pages[activeCode];

  const handleSave = async () => {
    if (!p) return;
    setSaving(true);
    try {
      await saveErrorPage(activeCode, {
        headline: p.headline,
        description: p.description,
        button_text: p.button_text,
        button_link: p.button_link,
        background_color: p.background_color,
      });
      notify.success(`Strona ${activeCode} zapisana`);
    } finally {
      setSaving(false);
    }
  };

  const update = (key: string, val: string) => {
    setPages((prev) => ({ ...prev, [activeCode]: { ...prev[activeCode], [key]: val } }));
  };

  return (
    <div>
      <PageHeader title="Strony błędów" description="Dostosuj strony 404, 403 i 500" />
      <Tabs value={activeCode} onValueChange={setActiveCode}>
        <TabsList>
          <TabsTrigger value="404">404</TabsTrigger>
          <TabsTrigger value="403">403</TabsTrigger>
          <TabsTrigger value="500">500</TabsTrigger>
        </TabsList>
        {["404", "403", "500"].map((code) => (
          <TabsContent key={code} value={code} className="mt-4">
            {pages[code] && (
              <SettingsSection title={`Strona błędu ${code}`}>
                <SettingsField id="headline" label="Nagłówek">
                  <Input value={pages[code].headline} onChange={(e) => update("headline", e.target.value)} />
                </SettingsField>
                <SettingsField id="desc" label="Opis">
                  <Textarea
                    value={pages[code].description}
                    onChange={(e) => update("description", e.target.value)}
                    rows={3}
                  />
                </SettingsField>
                <SettingsField id="btn" label="Tekst przycisku">
                  <Input value={pages[code].button_text} onChange={(e) => update("button_text", e.target.value)} />
                </SettingsField>
                <SettingsField id="link" label="Link przycisku">
                  <Input value={pages[code].button_link} onChange={(e) => update("button_link", e.target.value)} />
                </SettingsField>
                <SettingsField id="bg" label="Kolor tła">
                  <Input
                    value={pages[code].background_color}
                    onChange={(e) => update("background_color", e.target.value)}
                  />
                </SettingsField>
                <Button onClick={handleSave} disabled={saving}>
                  Zapisz
                </Button>
              </SettingsSection>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
