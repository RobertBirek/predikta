import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Plus, BarChart3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/features/shared/helpers/messages";
import type { LandingSectionRow } from "@/features/landing/types";

type ABTestVariant = Record<string, unknown> & { _label?: string };

type ABTestRow = {
  id: string;
  name: string;
  is_active: boolean;
  variants: ABTestVariant[];
  weights: number[];
  impressions: number;
  clicks: number;
};

type ABTestSheetProps = {
  section: LandingSectionRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export default function ABTestSheet({ section, open, onOpenChange }: ABTestSheetProps) {
  const [tests, setTests] = useState<ABTestRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open || !section) return;
    setLoading(true);
    supabase
      .from("landing_ab_tests")
      .select("*")
      .eq("section_id", section.id)
      .then(({ data }) => {
        setTests((data ?? []) as unknown as ABTestRow[]);
        setLoading(false);
      });
  }, [open, section]);

  const createTest = async () => {
    if (!section) return;
    const { data } = await supabase
      .from("landing_ab_tests")
      .insert({
        section_id: section.id,
        name: `Test ${tests.length + 1}`,
        variants: [
          { ...section.content, _label: "Oryginał" },
          { ...section.content, _label: "Wariant B" },
        ],
        weights: [50, 50],
      })
      .select()
      .single();
    if (data) {
      setTests([...tests, data as unknown as ABTestRow]);
      notify.success("Test utworzony");
    }
  };

  const toggleTest = async (id: string, isActive: boolean) => {
    await supabase.from("landing_ab_tests").update({ is_active: isActive }).eq("id", id);
    setTests(tests.map((t) => (t.id === id ? { ...t, is_active: isActive } : t)));
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>A/B Testing</SheetTitle>
          <SheetDescription>Twórz warianty sekcji i mierz, która wersja działa lepiej.</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-4">
          {tests.map((test) => (
            <Card key={test.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{test.name}</p>
                <Switch checked={test.is_active} onCheckedChange={(v) => toggleTest(test.id, v)} />
              </div>
              <div className="space-y-2">
                {(test.variants ?? []).map((v, idx: number) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 text-xs text-muted-foreground border rounded px-2 py-1"
                  >
                    <span className="font-medium">{v._label || `Wariant ${idx + 1}`}</span>
                    <span className="ml-auto">Waga: {test.weights?.[idx] ?? 0}%</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span>
                  <BarChart3 className="inline h-3 w-3 mr-1" />
                  Wyświetlenia: {test.impressions}
                </span>
                <span>Kliknięcia: {test.clicks}</span>
              </div>
            </Card>
          ))}

          {tests.length === 0 && !loading && (
            <p className="text-sm text-muted-foreground text-center py-4">Brak testów dla tej sekcji.</p>
          )}

          <Button onClick={createTest} className="w-full">
            <Plus className="mr-2 h-4 w-4" /> Nowy test A/B
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
