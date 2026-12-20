import { useState } from "react";
import { requestId } from "@/lib/requestId";
import { Sparkles, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useDrawAiConsent } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Checkbox } from "@/components/ui/checkbox";

export default function DrawsDreamPage() {
  const { consent, setConsent } = useDrawAiConsent();
  const [keywords, setKeywords] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ numbers: number[]; narrative: string } | null>(null);

  const handleGenerate = async () => {
    if (!keywords.trim() || !consent || loading) return;
    setConsent(false);
    setLoading(true);
    setResult(null);
    try {
      const { data: sessionData } = await (await import("@/integrations/supabase/client")).supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Brak sesji");
      const resp = await fetch("/api/draws/ai/dream-numbers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "Idempotency-Key": requestId(),
        },
        body: JSON.stringify({ keywords: keywords.trim(), consent_given: consent }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Błąd");
      setResult(json);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Nie udało się wygenerować liczb");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sennik liczb"
        description="Wpisz słowa ze snu, a AI poda Ci liczby na podstawie tradycyjnych ksiąg snów."
      />

      <div className="rounded-xl border p-4 space-y-3">
        <label className="block">
          <span className="text-sm font-medium">Opisz swój sen</span>
          <textarea
            value={keywords}
            maxLength={500}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="np. woda, kot, samolot, las..."
            className="mt-1 w-full rounded border px-3 py-2 text-sm bg-background h-24 resize-none"
          />
        </label>

        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
          <span className="leading-6 text-muted-foreground">
            Zgadzam się na wysłanie słów kluczowych do dostawcy AI w celu interpretacji. Zgoda dotyczy jednego wysłania.
          </span>
        </label>

        <button
          onClick={handleGenerate}
          disabled={loading || !keywords.trim() || !consent}
          className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {loading ? "Interpretacja..." : "Interpretuj sen"}
        </button>
      </div>

      {result && (
        <div className="rounded-xl border p-6 space-y-4">
          <div className="flex flex-wrap gap-3 justify-center">
            {result.numbers.map((n, i) => (
              <div
                key={i}
                className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-lg font-mono font-bold shadow-lg"
              >
                {n}
              </div>
            ))}
          </div>
          <div className="text-sm text-muted-foreground whitespace-pre-line">{result.narrative}</div>
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800 dark:text-amber-200">
            Sennik liczb to narzędzie rozrywkowe i kulturowe. Nie ma naukowych podstaw. Wyniki gier liczbowych są losowe
            — żadna interpretacja snów ani system nie jest w stanie przewidzieć wyników losowania.
          </p>
        </div>
      </div>
    </div>
  );
}
