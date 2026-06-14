import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ClipboardList, Plus, Pencil, Trash2, Copy, BarChart3 } from 'lucide-react';
import { DataTable } from '@/features/shared/table/DataTable';
import { notify, MSG, confirmDeleteText } from '@/features/shared/helpers/messages';
import { useHasPermission } from '@/hooks/useHasPermission';
import type { SurveyRow, QuestionRow } from '@/features/surveys/types';
import { formatTime } from '@/features/surveys/types';
import { SurveyEditor } from '@/components/surveys/SurveyEditor';
import { SurveyResults } from '@/components/surveys/SurveyResults';

export default function SurveysSettingsPage() {
  const { allowed: canManage } = useHasPermission('surveys.manage');

  const [surveys, setSurveys] = useState<SurveyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSurvey, setEditingSurvey] = useState<SurveyRow | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [resultsSurvey, setResultsSurvey] = useState<SurveyRow | null>(null);

  const fetchSurveys = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.rpc('list_surveys_with_stats', { _limit: 500 }) as unknown as { data: SurveyRow[] | null };
    setSurveys(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchSurveys();
  }, [fetchSurveys]);

  const handleDelete = async (survey: SurveyRow) => {
    if (!window.confirm(confirmDeleteText(`ankietę "${survey.title}"`))) return;
    try {
      const { error } = await supabase.from('surveys').delete().eq('id', survey.id);
      if (error) throw error;
      notify.success(MSG.DELETED, `Ankieta "${survey.title}" usunięta`);
      void fetchSurveys();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const handleDuplicate = async (survey: SurveyRow) => {
    try {
      const { data: questions } = await supabase
        .from('survey_questions')
        .select('question_text, question_type, options, sort_order, required')
        .eq('survey_id', survey.id)
        .order('sort_order', { ascending: true }) as unknown as { data: Omit<QuestionRow, 'id' | 'survey_id' | 'created_at'>[] | null };

      const { data: newSurvey, error: createError } = await supabase
        .from('surveys')
        .insert({
          title: `${survey.title} (kopia)`,
          description: survey.description,
          is_active: false,
          starts_at: survey.starts_at,
          ends_at: survey.ends_at,
        })
        .select('id')
        .single() as unknown as { data: { id: string } | null; error: unknown };

      if (createError) throw createError;

      if (newSurvey && questions) {
        const inserts = questions.map((q) => ({
          survey_id: newSurvey.id,
          question_text: q.question_text,
          question_type: q.question_type,
          options: q.options,
          sort_order: q.sort_order,
          required: q.required,
        }));
        const { error: qError } = await supabase.from('survey_questions').insert(inserts as never);
        if (qError) throw qError;
      }

      notify.success(MSG.CREATED, `Ankieta "${survey.title}" została skopiowana`);
      void fetchSurveys();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const openEditor = (survey?: SurveyRow | null) => {
    setEditingSurvey(survey ?? null);
    setEditorOpen(true);
  };

  const openResults = (survey: SurveyRow) => {
    setResultsSurvey(survey);
    setResultsOpen(true);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5" /> Ankiety
          </CardTitle>
          <CardDescription>
            Zarządzaj ankietami: twórz, edytuj pytania, publikuj i przeglądaj wyniki.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={surveys}
            loading={loading}
            searchPlaceholder="Szukaj ankiet..."
            searchableText={(s) => `${s.title} ${s.description}`}
            emptyTitle="Brak ankiet"
            emptyDescription="Kliknij „Nowa ankieta”, aby utworzyć pierwszą."
            columns={[
              { id: 'title', header: 'Tytuł', sortable: true, accessor: (s) => s.title, className: 'font-medium', cell: (s) => s.title },
              {
                id: 'status', header: 'Status',
                cell: (s) => s.is_active
                  ? <Badge variant="default" className="bg-green-600">Aktywna</Badge>
                  : <Badge variant="secondary">Nieaktywna</Badge>,
              },
              { id: 'questions', header: 'Pytań', cell: (s) => <span className="text-sm text-muted-foreground">{s.question_count}</span> },
              { id: 'responses', header: 'Odpowiedzi', cell: (s) => <span className="text-sm text-muted-foreground">{s.response_count}</span> },
              { id: 'created', header: 'Utworzono', sortable: true, accessor: (s) => s.created_at, cell: (s) => <span className="text-sm text-muted-foreground">{formatTime(s.created_at)}</span> },
              { id: 'updated', header: 'Aktualizacja', sortable: true, accessor: (s) => s.updated_at, cell: (s) => <span className="text-sm text-muted-foreground">{formatTime(s.updated_at)}</span> },
            ]}
            rowActions={(s) => (
              <div className="flex justify-end gap-1">
                {s.response_count > 0 && (
                  <Button variant="outline" size="sm" onClick={() => openResults(s)}>
                    <BarChart3 className="mr-1 h-4 w-4" /> Wyniki
                  </Button>
                )}
                {canManage && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => openEditor(s)}>
                      <Pencil className="mr-1 h-4 w-4" /> Edytuj
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDuplicate(s)}>
                      <Copy className="mr-1 h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" className="text-destructive" onClick={() => handleDelete(s)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            )}
          />

          {canManage && (
            <div className="mt-4">
              <Button onClick={() => openEditor(null)}>
                <Plus className="mr-2 h-4 w-4" /> Nowa ankieta
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <SurveyEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        survey={editingSurvey}
        onSaved={fetchSurveys}
      />

      <SurveyResults
        open={resultsOpen}
        onOpenChange={setResultsOpen}
        survey={resultsSurvey}
      />
    </div>
  );
}
