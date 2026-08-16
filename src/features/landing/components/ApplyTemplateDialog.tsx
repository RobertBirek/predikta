import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getSectionLabel } from "../registry";
import { Loader2 } from "lucide-react";

type ApplyTemplateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionType: string;
  onApply: (content: Record<string, unknown>) => void;
};

type TemplateRow = Database["public"]["Tables"]["landing_section_templates"]["Row"];

export default function ApplyTemplateDialog({ open, onOpenChange, sectionType, onApply }: ApplyTemplateDialogProps) {
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    supabase
      .from("landing_section_templates")
      .select("*")
      .eq("section_type", sectionType)
      .then(({ data }) => {
        setTemplates(data ?? []);
        setLoading(false);
      });
  }, [open, sectionType]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Zastosuj szablon</DialogTitle>
          <DialogDescription>Wybierz szablon dla sekcji: {getSectionLabel(sectionType)}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : templates.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-4">
            Brak szablonów dla tego typu sekcji. Dodaj je w panelu Szablony sekcji.
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {templates.map((t) => (
              <Card
                key={t.id}
                className="p-3 flex items-center justify-between cursor-pointer hover:bg-muted/50"
                onClick={() => {
                  onApply(t.content as unknown as Record<string, unknown>);
                  onOpenChange(false);
                }}
              >
                <div>
                  <p className="text-sm font-medium">{t.name}</p>
                  {t.description && <p className="text-xs text-muted-foreground">{t.description}</p>}
                </div>
                <Button size="sm" variant="outline">
                  Zastosuj
                </Button>
              </Card>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
