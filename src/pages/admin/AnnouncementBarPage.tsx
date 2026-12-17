import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { fetchAnnouncementBar, saveAnnouncementBar } from "@/features/announcement-bar/api";
import { notify } from "@/features/shared/helpers/messages";

export default function AnnouncementBarPage() {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [bgColor, setBgColor] = useState("#3b82f6");
  const [textColor, setTextColor] = useState("#ffffff");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAnnouncementBar().then((s) => {
      setEnabled(s.enabled);
      setText(s.text ?? "");
      setLinkUrl(s.link_url ?? "");
      setLinkText(s.link_text ?? "");
      setBgColor(s.background_color ?? "#3b82f6");
      setTextColor(s.text_color ?? "#ffffff");
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveAnnouncementBar({
        enabled,
        text,
        link_url: linkUrl,
        link_text: linkText,
        background_color: bgColor,
        text_color: textColor,
      });
      notify.success("Pasek ogłoszeń zapisany");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Pasek ogłoszeń" description="Górny pasek z komunikatem i linkiem" />
      <SettingsSection title="Ustawienia paska">
        <div className="flex items-center gap-2 mb-4">
          <Switch id="enabled" checked={enabled} onCheckedChange={setEnabled} />
          <label htmlFor="enabled" className="text-sm">
            Widoczny
          </label>
        </div>
        {enabled && (
          <div
            className="mb-4 rounded-md border p-3 text-center text-sm"
            style={{ backgroundColor: bgColor, color: textColor }}
          >
            {text || "Podgląd komunikatu"} {linkUrl && <span className="ml-2 underline">{linkText}</span>}
          </div>
        )}
        <SettingsField id="text" label="Treść">
          <Input
            id="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Zniżka 20% na pierwszy miesiąc!"
          />
        </SettingsField>
        <SettingsField id="link-url" label="Link URL">
          <Input id="link-url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="/cennik" />
        </SettingsField>
        <SettingsField id="link-text" label="Tekst linku">
          <Input id="link-text" value={linkText} onChange={(e) => setLinkText(e.target.value)} />
        </SettingsField>
        <div className="flex gap-4">
          <SettingsField id="bg" label="Kolor tła">
            <div className="flex gap-2">
              <Input
                id="bg"
                type="color"
                className="w-12 p-1"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
              />
              <Input aria-label="Kod koloru tła" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
            </div>
          </SettingsField>
          <SettingsField id="txt" label="Kolor tekstu">
            <div className="flex gap-2">
              <Input
                type="color"
                id="txt"
                className="w-12 p-1"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
              />
              <Input aria-label="Kod koloru tekstu" value={textColor} onChange={(e) => setTextColor(e.target.value)} />
            </div>
          </SettingsField>
        </div>
        <Button onClick={handleSave} disabled={saving}>
          Zapisz
        </Button>
      </SettingsSection>
    </div>
  );
}
