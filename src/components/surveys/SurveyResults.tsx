import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BarChart3, FileDown } from 'lucide-react';
import { notify, MSG } from '@/features/shared/helpers/messages';
import type { SurveyRow, ResultsRow } from '@/features/surveys/types';
import { QUESTION_TYPES } from '@/features/surveys/types';

export function SurveyResults({
  open,
  onOpenChange,
  survey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  survey: SurveyRow | null;
}) {
  const [results, setResults] = useState<ResultsRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !survey) return;
    setLoading(true);
    void (async () => {
      const { data } = await supabase.rpc('get_survey_results', { _survey_id: survey.id }) as unknown as { data: ResultsRow[] | null };
      setResults(data ?? []);
      setLoading(false);
    })();
  }, [open, survey]);

  const handleExportCsv = async () => {
    if (!survey) return;
    try {
      const { data: csvContent } = await supabase.rpc('export_survey_csv', { _survey_id: survey.id }) as unknown as { data: string | null };
      if (!csvContent) {
        notify.error(MSG.ACTION_ERROR, 'Brak danych do eksportu');
        return;
      }
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ankieta-${survey.title.replace(/[^a-zA-Z0-9]/g, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify.success('Eksport CSV', 'Plik CSV został pobrany');
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            Wyniki: {survey?.title}
          </DialogTitle>
          <DialogDescription>
            {survey && `Liczba odpowiedzi: ${results.length > 0 ? results[0].total_answers : 0}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <FileDown className="mr-2 h-4 w-4" /> Eksport CSV
          </Button>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground">Ładowanie wyników…</p>
        ) : results.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak odpowiedzi w tej ankiecie.</p>
        ) : (
          <div className="space-y-6">
            {results.map((r) => (
              <Card key={r.question_id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">{r.question_text}</CardTitle>
                  <CardDescription className="text-xs">
                    {QUESTION_TYPES.find((t) => t.value === r.question_type)?.label} · {r.total_answers} odpowiedzi
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {r.question_type === 'text' && r.text_answers && (
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {r.text_answers.split('\n---\n').map((ans, i) => (
                        <p key={i} className="rounded-md bg-muted/40 px-3 py-1.5 text-sm whitespace-pre-wrap">{ans}</p>
                      ))}
                    </div>
                  )}

                  {r.question_type === 'rating' && (
                    <div className="space-y-2">
                      {r.rating_avg !== null && (
                        <p className="text-sm">Średnia ocena: <strong>{r.rating_avg}</strong> / 5</p>
                      )}
                      {r.rating_distribution && (
                        <div className="space-y-1">
                          {[5, 4, 3, 2, 1].map((star) => {
                            const count = r.rating_distribution?.[star] ?? 0;
                            const total = Object.values(r.rating_distribution ?? {}).reduce((a, b) => a + b, 0);
                            const pct = total > 0 ? (count / total) * 100 : 0;
                            return (
                              <div key={star} className="flex items-center gap-2 text-xs">
                                <span className="w-4 text-right">{star}</span>
                                <div className="flex-1 h-4 rounded bg-muted overflow-hidden">
                                  <div className="h-full bg-yellow-400 rounded" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="w-8 text-right text-muted-foreground">{count}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {(r.question_type === 'single_choice' || r.question_type === 'multiple_choice') && r.choice_counts && (
                    <div className="space-y-1">
                      {Object.entries(r.choice_counts).map(([opt, count]) => {
                        const total = Object.values(r.choice_counts ?? {}).reduce((a, b) => a + b, 0);
                        const pct = total > 0 ? (count / total) * 100 : 0;
                        return (
                          <div key={opt} className="flex items-center gap-2 text-xs">
                            <span className="w-1/3 truncate">{opt}</span>
                            <div className="flex-1 h-4 rounded bg-muted overflow-hidden">
                              <div className="h-full bg-primary rounded" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-12 text-right text-muted-foreground">{count} ({Math.round(pct)}%)</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {r.total_answers === 0 && <p className="text-xs text-muted-foreground">Brak odpowiedzi na to pytanie.</p>}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
