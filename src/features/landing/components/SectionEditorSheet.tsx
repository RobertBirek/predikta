import { useHasPermission } from "@/hooks/useHasPermission";
import { adminChat, textFields, parseFields } from "@/features/ai-providers/adminChat";
import { useState, useEffect, useRef } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { FormActions } from "@/features/shared/forms/FormActions";
import DynamicField from "./DynamicField";
import MediaManagerSheet from "@/features/storage/MediaManagerSheet";
import { Smartphone, Tablet, Monitor, Sparkles, Save, Languages } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSectionType } from "../registry";
import { notify } from "@/features/shared/helpers/messages";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { LandingSectionRow } from "../types";

type SectionEditorSheetProps = {
  section: LandingSectionRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (
    id: string,
    updates: Partial<
      Pick<
        LandingSectionRow,
        | "content"
        | "is_published"
        | "custom_css"
        | "publish_at"
        | "auth_visibility"
        | "translations"
        | "animation"
        | "animation_delay"
      >
    >,
  ) => Promise<void>;
};

export default function SectionEditorSheet({ section, open, onOpenChange, onSave }: SectionEditorSheetProps) {
  const { allowed: canInvoke } = useHasPermission("ai.runtime.invoke");
  const [content, setContent] = useState<Record<string, unknown>>({});
  const [isPublished, setIsPublished] = useState(true);
  const [customCss, setCustomCss] = useState("");
  const [publishAt, setPublishAt] = useState("");
  const [authVisibility, setAuthVisibility] = useState("all");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaFieldKey, setMediaFieldKey] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, Record<string, unknown>>>({});
  const [translateLang, setTranslateLang] = useState("en");
  const [animation, setAnimation] = useState("");
  const [animationDelay, setAnimationDelay] = useState(0);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [consent, setConsent] = useState(false);
  const [savingBlock, setSavingBlock] = useState(false);

  const revision = useRef(0);
  useEffect(() => {
    revision.current++;
    setConsent(false);
  }, [open, section, content]);
  const sectionType = section ? getSectionType(section.section_type) : undefined;

  useEffect(() => {
    if (section) {
      setContent(section.content ?? {});
      setIsPublished(section.is_published);
      setCustomCss(section.custom_css ?? "");
      setPublishAt(section.publish_at?.slice(0, 16) ?? "");
      setAuthVisibility(section.auth_visibility ?? "all");
      setTranslations(section.translations ?? {});
      setAnimation(section.animation ?? "");
      setAnimationDelay(section.animation_delay ?? 0);
    }
  }, [section]);

  const handleChange = (key: string, value: unknown) => {
    setContent((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    if (!section) return;
    setSaving(true);
    try {
      await onSave(section.id, {
        content,
        is_published: isPublished,
        custom_css: customCss || null,
        publish_at: publishAt || null,
        auth_visibility: authVisibility,
        translations,
        animation: animation || null,
        animation_delay: animationDelay,
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAiGenerate = async () => {
    if (!section || !sectionType || !canInvoke || !consent || aiGenerating) return;
    setConsent(false);
    const start = revision.current;
    setAiGenerating(true);
    try {
      const keys = textFields(sectionType.schema);
      if (!keys.length) throw new Error("Ta sekcja nie ma pól tekstowych.");
      const fields = Object.fromEntries(keys.map((k) => [k, sectionType.schema[k].label]));
      const output = await adminChat(
        "section",
        `Napisz po polsku teksty sekcji ${sectionType.label} dla Predikty. Bez obietnic wygranej. Zwróć tylko JSON, zastąp wszystkie etykiety tekstami bez HTML, zachowaj klucze. ${JSON.stringify(fields)}`,
        consent,
      );
      if (start !== revision.current)
        throw new Error("Sekcja zmieniła się w trakcie generowania. Zachowano bieżącą treść.");
      const generated = parseFields(output, keys);
      setContent((prev) => ({ ...prev, ...generated }));
      notify.success("Treść wygenerowana przez AI");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Błąd generowania treści AI");
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveAsBlock = async () => {
    if (!section || !sectionType) return;
    setSavingBlock(true);
    try {
      const name = window.prompt("Nazwa bloku:", sectionType.label);
      if (!name) return;
      await supabase.from("reusable_blocks").insert({
        name,
        section_type: section.section_type,
        content: content as unknown as Json,
      });
      notify.success("Blok zapisany");
    } catch {
      notify.error("Błąd zapisu bloku");
    } finally {
      setSavingBlock(false);
    }
  };

  const handleGenerateTranslation = async (lang: string) => {
    if (!section || !sectionType || !canInvoke || !consent || aiGenerating) return;
    setConsent(false);
    const start = revision.current;
    setAiGenerating(true);
    try {
      const keys = textFields(sectionType.schema).filter(
        (k) => typeof content[k] === "string" && String(content[k]).trim(),
      );
      if (!keys.length) throw new Error("Brak tekstu do tłumaczenia.");
      const fields = Object.fromEntries(keys.map((k) => [k, content[k]]));
      const output = await adminChat(
        "translation",
        `Przetłumacz wartości z polskiego na ${lang}. Zachowaj wszystkie klucze, zwróć tylko JSON bez HTML. ${JSON.stringify(fields)}`,
        consent,
      );
      if (start !== revision.current)
        throw new Error("Sekcja zmieniła się w trakcie generowania. Zachowano bieżącą treść.");
      const parsed = parseFields(output, keys);
      setTranslations((prev) => ({ ...prev, [lang]: { ...prev[lang], ...parsed } }));
      notify.success(`Tłumaczenie na ${lang.toUpperCase()} wygenerowane`);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Błąd tłumaczenia");
    } finally {
      setAiGenerating(false);
    }
  };

  const openMedia = (key: string) => {
    setMediaFieldKey(key);
    setMediaOpen(true);
  };

  const handleMediaSelect = (url: string) => {
    if (mediaFieldKey) {
      handleChange(mediaFieldKey, url);
    }
  };

  if (!section || !sectionType) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <div className="flex items-center justify-between pr-8">
            <SheetTitle>Edycja: {sectionType.label}</SheetTitle>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewDevice("desktop")}
                className={`p-1.5 rounded transition-colors ${previewDevice === "desktop" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                title="Desktop"
              >
                <Monitor className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice("tablet")}
                className={`p-1.5 rounded transition-colors ${previewDevice === "tablet" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                title="Tablet"
              >
                <Tablet className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice("mobile")}
                className={`p-1.5 rounded transition-colors ${previewDevice === "mobile" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                title="Mobile"
              >
                <Smartphone className="h-4 w-4" />
              </button>
            </div>
          </div>
          <SheetDescription>Edytuj treść sekcji. Wszystkie zmiany są zapisywane ręcznie.</SheetDescription>
        </SheetHeader>

        <div
          className={`mt-6 space-y-4 transition-all ${previewDevice === "mobile" ? "max-w-[375px] mx-auto" : previewDevice === "tablet" ? "max-w-[768px] mx-auto" : ""}`}
        >
          {Object.entries(sectionType.schema).map(([key, def]) => {
            if (def.type === "repeater") {
              const items = (content[key] as Record<string, unknown>[]) ?? [];
              return (
                <div key={key} className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">{def.label}</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const empty: Record<string, unknown> = {};
                        if (def.fields) {
                          Object.keys(def.fields).forEach((k) => {
                            empty[k] = "";
                          });
                        }
                        handleChange(key, [...items, empty]);
                      }}
                    >
                      + Dodaj
                    </Button>
                  </div>
                  {items.map((item, idx) => (
                    <div key={idx} className="space-y-2 rounded-md border bg-muted/30 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Element {idx + 1}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-destructive"
                          onClick={() => {
                            const updated = items.filter((_, i) => i !== idx);
                            handleChange(key, updated);
                          }}
                        >
                          Usuń
                        </Button>
                      </div>
                      {def.fields &&
                        Object.entries(def.fields).map(([fk, fdef]) => (
                          <DynamicField
                            key={fk}
                            fieldKey={fk}
                            def={fdef}
                            value={item[fk]}
                            onChange={(_, val) => {
                              const updated = [...items];
                              updated[idx] = { ...updated[idx], [fk]: val };
                              handleChange(key, updated);
                            }}
                            onOpenMedia={openMedia}
                          />
                        ))}
                    </div>
                  ))}
                  {items.length === 0 && (
                    <p className="text-xs text-muted-foreground">Brak elementów. Kliknij "+ Dodaj".</p>
                  )}
                </div>
              );
            }

            return (
              <DynamicField
                key={key}
                fieldKey={key}
                def={def}
                value={content[key]}
                onChange={handleChange}
                onOpenMedia={openMedia}
              />
            );
          })}

          <div className="space-y-2">
            <Label htmlFor="custom-css" className="text-sm">
              Własny CSS (klasa .section-{section.id})
            </Label>
            <Textarea
              id="custom-css"
              value={customCss}
              onChange={(e) => setCustomCss(e.target.value)}
              rows={4}
              className="font-mono text-xs"
              placeholder=".section-{id} { background: red; }"
            />
          </div>

          {canInvoke && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={consent}
                disabled={aiGenerating}
                onChange={(e) => setConsent(e.target.checked)}
              />
              Zgadzam się na jednorazowe wysłanie dostawcy AI nazw pól do generowania treści lub tekstów sekcji do
              tłumaczenia. Pomiń dane osobowe i poufne.
            </label>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAiGenerate}
              disabled={aiGenerating || !canInvoke || !consent}
              className="flex-1"
            >
              <Sparkles className="mr-2 h-4 w-4" /> {aiGenerating ? "Generowanie..." : "Generuj treść AI"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveAsBlock}
              disabled={savingBlock}
              className="flex-1"
            >
              <Save className="mr-2 h-4 w-4" /> {savingBlock ? "Zapisywanie..." : "Zapisz jako blok"}
            </Button>
          </div>

          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4" />
              <Label className="text-sm font-medium">Tłumaczenia</Label>
            </div>
            <div className="flex gap-2">
              <Select value={translateLang} onValueChange={setTranslateLang}>
                <SelectTrigger className="flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">Angielski (EN)</SelectItem>
                  <SelectItem value="de">Niemiecki (DE)</SelectItem>
                  <SelectItem value="fr">Francuski (FR)</SelectItem>
                  <SelectItem value="es">Hiszpański (ES)</SelectItem>
                  <SelectItem value="uk">Ukraiński (UK)</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={aiGenerating || !canInvoke || !consent}
                onClick={() => handleGenerateTranslation(translateLang)}
              >
                <Sparkles className="mr-2 h-4 w-4" /> Tłumacz AI
              </Button>
            </div>
            {Object.keys(translations).length > 0 && (
              <p className="text-xs text-muted-foreground">
                Tłumaczenia: {Object.keys(translations).join(", ").toUpperCase()}
              </p>
            )}
            {Object.entries(translations).map(([lang, trans]) => (
              <div key={lang} className="text-xs border rounded p-2">
                <strong className="uppercase">{lang}:</strong> {Object.keys(trans).length} pól przetłumaczonych
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Animacja wejścia</Label>
            <Select value={animation} onValueChange={setAnimation}>
              <SelectTrigger>
                <SelectValue placeholder="Brak animacji" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Brak</SelectItem>
                <SelectItem value="fade-up">Fade In (od dołu)</SelectItem>
                <SelectItem value="fade-down">Fade In (od góry)</SelectItem>
                <SelectItem value="fade-left">Fade In (z lewej)</SelectItem>
                <SelectItem value="fade-right">Fade In (z prawej)</SelectItem>
                <SelectItem value="scale-up">Scale In (powiększenie)</SelectItem>
                <SelectItem value="slide-up">Slide Up</SelectItem>
              </SelectContent>
            </Select>
            {animation && (
              <div className="flex items-center gap-2">
                <Label className="text-xs">Opóźnienie (ms):</Label>
                <Input
                  type="number"
                  value={animationDelay}
                  onChange={(e) => setAnimationDelay(Number(e.target.value))}
                  className="w-24 h-8 text-xs"
                  min={0}
                  max={5000}
                  step={100}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Switch id="is-published" checked={isPublished} onCheckedChange={setIsPublished} />
            <Label htmlFor="is-published" className="text-sm">
              {isPublished ? "Opublikowana" : "Szkic"}
            </Label>
          </div>

          <div className="space-y-2">
            <Label htmlFor="publish-at" className="text-sm">
              Zaplanuj publikację
            </Label>
            <Input
              id="publish-at"
              type="datetime-local"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Widoczność</Label>
            <div className="flex gap-2">
              {[
                { value: "all", label: "Wszyscy" },
                { value: "logged_in", label: "Zalogowani" },
                { value: "logged_out", label: "Niezalogowani" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAuthVisibility(opt.value)}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${authVisibility === opt.value ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <FormActions
            submitLabel="Zapisz sekcję"
            onCancel={() => onOpenChange(false)}
            loading={saving}
            onSubmit={handleSave}
            submitType="button"
          />
        </div>
      </SheetContent>

      <MediaManagerSheet open={mediaOpen} onOpenChange={setMediaOpen} onSelect={handleMediaSelect} />
    </Sheet>
  );
}
