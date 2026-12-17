import { useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/features/shared/helpers/messages";
import { Sparkles, Loader2 } from "lucide-react";

const PAGE_OPTIONS = [
  { value: "home", label: "Strona główna" },
  { value: "features", label: "Funkcje" },
  { value: "pricing", label: "Cennik" },
  { value: "contact", label: "Kontakt" },
];

export default function AiSeoAnalysisPage() {
  const [content, setContent] = useState("");
  const [selectedPage, setSelectedPage] = useState("home");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const handleLoadPageContent = async () => {
    const { data } = await supabase
      .from("landing_sections")
      .select("content")
      .eq("page", selectedPage)
      .eq("is_published", true);
    if (data) {
      const text = (data ?? []).map((s: Record<string, unknown>) => JSON.stringify(s.content)).join("\n\n");
      setContent(text);
    }
  };

  const handleAnalyze = async () => {
    if (!content.trim()) {
      notify.error("Wprowadź treść do analizy");
      return;
    }
    setAnalyzing(true);
    setResult(null);
    try {
      const { data } = await supabase.functions
        .invoke("ai-runtime", {
          body: {
            messages: [
              {
                role: "user",
                content: `Jesteś ekspertem SEO. Przeanalizuj poniższą treść strony i zaproponuj optymalizacje SEO: meta title, meta description, nagłówki, słowa kluczowe, struktura. Odpowiedz po polsku.\n\n${content.slice(0, 8000)}`,
              },
            ],
          },
        })
        .catch(() => ({ data: null }));
      if (data) {
        setResult(typeof data === "string" ? data : data.choices?.[0]?.message?.content || JSON.stringify(data));
      } else {
        notify.error("AI runtime niedostępny. Skonfiguruj provider AI.");
      }
    } catch {
      notify.error("Błąd analizy");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div>
      <PageHeader title="Analiza SEO z AI" description="Skanuj treść strony i otrzymuj sugestie optymalizacji SEO." />
      <div className="space-y-4 max-w-3xl">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label>Załaduj treść strony</Label>
            <Select value={selectedPage} onValueChange={setSelectedPage}>
              <SelectTrigger aria-label="Strona do analizy">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={handleLoadPageContent}>
            Załaduj
          </Button>
        </div>
        <div className="space-y-2">
          <Label>Treść do analizy</Label>
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={12}
            className="font-mono text-sm"
            placeholder="Wklej treść strony lub załaduj automatycznie..."
          />
        </div>
        <Button onClick={handleAnalyze} disabled={analyzing}>
          {analyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          {analyzing ? "Analizowanie..." : "Analizuj SEO"}
        </Button>
        {result && <Card className="p-4 whitespace-pre-wrap text-sm">{result}</Card>}
      </div>
    </div>
  );
}
