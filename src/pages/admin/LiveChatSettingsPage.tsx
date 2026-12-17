import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/features/shared/helpers/messages";

export default function LiveChatSettingsPage() {
  const [enabled, setEnabled] = useState(false);
  const [position, setPosition] = useState("right");
  const [buttonLabel, setButtonLabel] = useState("Kontakt");
  const [buttonColor, setButtonColor] = useState("#3b82f6");
  const [mode, setMode] = useState("form");
  const [linkUrl, setLinkUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [formTitle, setFormTitle] = useState("Napisz do nas");
  const [formPlaceholder, setFormPlaceholder] = useState("Twoja wiadomość...");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from("live_chat_settings")
      .select("*")
      .eq("id", true)
      .single()
      .then(({ data }) => {
        if (!data) return;
        setEnabled(data.enabled);
        setPosition(data.position ?? "right");
        setButtonLabel(data.button_label ?? "Kontakt");
        setButtonColor(data.button_color ?? "#3b82f6");
        setMode(data.mode ?? "form");
        setLinkUrl(data.link_url ?? "");
        setWhatsappNumber(data.whatsapp_number ?? "");
        setFormTitle(data.form_title ?? "Napisz do nas");
        setFormPlaceholder(data.form_placeholder ?? "Twoja wiadomość...");
      });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await supabase.from("live_chat_settings").upsert({
        id: true,
        enabled,
        position,
        button_label: buttonLabel,
        button_color: buttonColor,
        mode,
        link_url: linkUrl,
        whatsapp_number: whatsappNumber,
        form_title: formTitle,
        form_placeholder: formPlaceholder,
      });
      notify.success("Ustawienia czatu zapisane");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Widżet live chat" description="Przycisk kontaktu na stronie publicznej" />
      <SettingsSection title="Ustawienia">
        <div className="flex items-center gap-2 mb-4">
          <Switch id="enabled" checked={enabled} onCheckedChange={setEnabled} />
          <label htmlFor="enabled" className="text-sm">
            Widoczny na stronie
          </label>
        </div>

        <SettingsField id="pos" label="Pozycja">
          <Select value={position} onValueChange={setPosition}>
            <SelectTrigger id="pos">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="left">Lewy dolny róg</SelectItem>
              <SelectItem value="right">Prawy dolny róg</SelectItem>
            </SelectContent>
          </Select>
        </SettingsField>

        <SettingsField id="mode" label="Tryb">
          <Select value={mode} onValueChange={setMode}>
            <SelectTrigger id="mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="form">Formularz kontaktowy</SelectItem>
              <SelectItem value="link">Link zewnętrzny</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
            </SelectContent>
          </Select>
        </SettingsField>

        <SettingsField id="color" label="Kolor przycisku">
          <div className="flex gap-2">
            <Input
              type="color"
              id="color"
              className="w-12 p-1"
              value={buttonColor}
              onChange={(e) => setButtonColor(e.target.value)}
            />
            <Input
              aria-label="Kod koloru przycisku"
              value={buttonColor}
              onChange={(e) => setButtonColor(e.target.value)}
            />
          </div>
        </SettingsField>

        {mode === "form" && (
          <>
            <SettingsField id="ft" label="Tytuł formularza">
              <Input id="ft" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} />
            </SettingsField>
            <SettingsField id="fp" label="Placeholder wiadomości">
              <Input id="fp" value={formPlaceholder} onChange={(e) => setFormPlaceholder(e.target.value)} />
            </SettingsField>
          </>
        )}
        {mode === "link" && (
          <SettingsField id="lu" label="URL docelowy">
            <Input id="lu" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://..." />
          </SettingsField>
        )}
        {mode === "whatsapp" && (
          <SettingsField id="wa" label="Numer WhatsApp (z kodem kraju)">
            <Input
              id="wa"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="48123456789"
            />
          </SettingsField>
        )}

        <Button onClick={handleSave} disabled={saving}>
          Zapisz
        </Button>
      </SettingsSection>
    </div>
  );
}
