import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Plus, Trash2 } from "lucide-react";
import { sectionRegistry } from "../registry";
import type { FieldType, PromptField } from "../types";
import { buildPrompt } from "../utils/promptTemplate";
import { formatBrandingForPrompt } from "../utils/brandingContext";
import { useBranding } from "@/contexts/BrandingContext";
import PromptPreview from "./PromptPreview";

const FIELD_TYPES: { label: string; value: FieldType }[] = [
  { label: "Tekst", value: "text" },
  { label: "Tekst wieloliniowy", value: "textarea" },
  { label: "Obraz (URL)", value: "image" },
  { label: "Kolor", value: "color" },
  { label: "Lista (repeater)", value: "repeater" },
];

export default function PromptGeneratorForm() {
  const branding = useBranding();
  const [sectionType, setSectionType] = useState("hero");
  const [customLabel, setCustomLabel] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<PromptField[]>([
    { name: "headline", type: "text", required: true, description: "Główny nagłówek" },
  ]);
  const [generatedPrompt, setGeneratedPrompt] = useState("");

  const isCustom = sectionType === "__custom__";
  const sectionLabel = isCustom
    ? customLabel
    : (sectionRegistry.find((s) => s.type === sectionType)?.label ?? sectionType);

  const addField = () => {
    setFields([...fields, { name: "", type: "text", required: false, description: "" }]);
  };

  const removeField = (index: number) => {
    setFields(fields.filter((_, i) => i !== index));
  };

  const updateField = (index: number, key: keyof PromptField, value: string | boolean) => {
    setFields(fields.map((f, i) => (i === index ? { ...f, [key]: value } : f)));
  };

  const handleGenerate = () => {
    const brandingContext = formatBrandingForPrompt(branding);
    const input = {
      sectionLabel,
      description,
      fields,
    };
    setGeneratedPrompt(buildPrompt(input, brandingContext));
  };

  const canGenerate = (isCustom ? customLabel.trim() : sectionType) && description.trim();

  return (
    <div className="space-y-6">
      <SettingsField id="section-type" label="Typ sekcji">
        <Select value={sectionType} onValueChange={setSectionType}>
          <SelectTrigger aria-label="Typ sekcji">
            <SelectValue placeholder="Wybierz typ sekcji" />
          </SelectTrigger>
          <SelectContent>
            {sectionRegistry.map((s) => (
              <SelectItem key={s.type} value={s.type}>
                {s.label}
              </SelectItem>
            ))}
            <SelectItem value="__custom__">Własny typ</SelectItem>
          </SelectContent>
        </Select>
      </SettingsField>

      {isCustom && (
        <SettingsField id="custom-label" label="Nazwa własna" hint="Np. ComparisonTable, StatsCounter">
          <Input
            id="custom-label"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="Nazwa typu sekcji (PascalCase)"
          />
        </SettingsField>
      )}

      <SettingsField id="description" label="Opis sekcji" hint="Opisz jak ma wyglądać i działać sekcja">
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Np. Stwórz sekcję z gradientowym tłem, dużym headlinem pośrodku i dwoma przyciskami CTA..."
          rows={4}
        />
      </SettingsField>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Pola CMS</span>
          <Button type="button" variant="outline" size="sm" onClick={addField}>
            <Plus className="mr-1 h-3 w-3" /> Dodaj pole
          </Button>
        </div>

        {fields.map((field, index) => (
          <div key={index} className="flex items-start gap-2 rounded-lg border p-3">
            <div className="flex-1 space-y-2">
              <div className="flex gap-2">
                <div className="flex-1">
                  <Input
                    placeholder="Nazwa pola"
                    value={field.name}
                    onChange={(e) => updateField(index, "name", e.target.value)}
                  />
                </div>
                <Select value={field.type} onValueChange={(v) => updateField(index, "type", v as FieldType)}>
                  <SelectTrigger aria-label={`Typ pola ${index + 1}`} className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FIELD_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Input
                placeholder="Opis pola (opcjonalny)"
                value={field.description}
                onChange={(e) => updateField(index, "description", e.target.value)}
              />
            </div>
            <div className="flex items-center gap-1 pt-1">
              <label className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(e) => updateField(index, "required", e.target.checked)}
                  className="h-3 w-3"
                />
                wymagane
              </label>
              <Button
                type="button"
                aria-label={`Usuń pole ${index + 1}`}
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                onClick={() => removeField(index)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Button type="button" onClick={handleGenerate} disabled={!canGenerate}>
        Generuj prompt
      </Button>

      {generatedPrompt && <PromptPreview prompt={generatedPrompt} />}
    </div>
  );
}
