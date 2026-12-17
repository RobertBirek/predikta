import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Plus, Trash2, FileDown, Boxes } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { sectionRegistry } from "@/features/landing/registry";
import { notify } from "@/features/shared/helpers/messages";

export default function SectionTemplatesPage() {
  const [templates, setTemplates] = useState<
    {
      id: string;
      name: string;
      description: string | null;
      section_type: string;
      content: Json;
      source_widgetlab_asset_id: string | null;
    }[]
  >([]);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState("hero");

  const load = () => {
    supabase
      .from("landing_section_templates")
      .select("*")
      .order("name")
      .then(({ data }) => setTemplates(data ?? []));
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    const sectionDef = sectionRegistry.find((s) => s.type === newType);
    const emptyContent: Json = {};
    if (sectionDef) {
      Object.entries(sectionDef.schema).forEach(([key, def]) => {
        if (def.type === "repeater") emptyContent[key] = [];
        else emptyContent[key] = "";
      });
    }
    await supabase.from("landing_section_templates").insert({
      name: newName.trim(),
      description: newDesc.trim(),
      section_type: newType,
      content: emptyContent,
    });
    setNewName("");
    setNewDesc("");
    load();
    notify.success("Szablon dodany");
  };

  const handleDelete = async (id: string) => {
    await supabase.from("landing_section_templates").delete().eq("id", id);
    load();
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(templates, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "section-templates.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Szablony sekcji"
        description="Zapisz wzorcowe sekcje do szybkiego użycia w builderze"
        actions={
          <Button variant="outline" onClick={handleExport}>
            <FileDown className="mr-2 h-4 w-4" /> Eksportuj JSON
          </Button>
        }
      />

      <SettingsSection title="Dodaj szablon">
        <div className="flex gap-3 items-end flex-wrap">
          <div className="w-40">
            <Select value={newType} onValueChange={setNewType}>
              <SelectTrigger aria-label="Typ sekcji">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sectionRegistry.map((s) => (
                  <SelectItem key={s.type} value={s.type}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[150px]">
            <Input placeholder="Nazwa szablonu" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <div className="flex-1 min-w-[150px]">
            <Input placeholder="Opis (opcjonalnie)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          </div>
          <Button onClick={handleAdd} disabled={!newName.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj
          </Button>
        </div>
      </SettingsSection>

      <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {templates.map((t) => (
          <Card key={t.id} className="p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">{t.name}</p>
              <p className="text-xs text-muted-foreground">
                {t.description || (sectionRegistry.find((s) => s.type === t.section_type)?.label ?? t.section_type)}
                {t.source_widgetlab_asset_id && (
                  <span className="inline-flex items-center gap-1 ml-2 text-[10px] text-muted-foreground/60">
                    <Boxes className="h-3 w-3" /> WidgetLab
                  </span>
                )}
              </p>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => handleDelete(t.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </Card>
        ))}
        {templates.length === 0 && (
          <p className="col-span-full text-center text-sm text-muted-foreground py-8">
            Brak szablonów. Dodaj pierwszy.
          </p>
        )}
      </div>
    </div>
  );
}
