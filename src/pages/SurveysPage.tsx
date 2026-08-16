import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ClipboardCheck, ClipboardList, Star } from "lucide-react";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";

type QuestionType = "text" | "single_choice" | "multiple_choice" | "rating";

type SurveyRow = {
  id: string;
  title: string;
  description: string;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
};

type QuestionRow = {
  id: string;
  question_text: string;
  question_type: QuestionType;
  options: string[];
  sort_order: number;
  required: boolean;
};

type SurveyAnswersMap = Record<string, string | string[] | number | null>;

type UserResponseData = {
  response_id: string;
  answers: SurveyAnswersMap;
};

const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString("pl-PL") : "—");

function RatingInput({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={disabled}
          onClick={() => onChange(star)}
          className={`p-1 transition-colors ${disabled ? "cursor-not-allowed" : "cursor-pointer hover:scale-110"}`}
        >
          <Star
            className={`h-6 w-6 ${(value ?? 0) >= star ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`}
          />
        </button>
      ))}
    </div>
  );
}

export default function SurveysPage() {
  const { user } = useAuth();
  const [surveys, setSurveys] = useState<SurveyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());

  const [activeSurvey, setActiveSurvey] = useState<SurveyRow | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [answers, setAnswers] = useState<SurveyAnswersMap>({});
  const [submitting, setSubmitting] = useState(false);

  const [viewResponseSurvey, setViewResponseSurvey] = useState<SurveyRow | null>(null);
  const [responseQuestions, setResponseQuestions] = useState<QuestionRow[]>([]);
  const [responseData, setResponseData] = useState<SurveyAnswersMap>({});
  const [loadingResponse, setLoadingResponse] = useState(false);

  const fetchSurveys = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase
      .from("surveys")
      .select("id, title, description, is_active, starts_at, ends_at, created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false })) as unknown as { data: SurveyRow[] | null };
    setSurveys(data ?? []);
    setLoading(false);
  }, []);

  const checkCompleted = useCallback(async () => {
    if (!user) return;
    const { data } = (await supabase
      .from("survey_responses")
      .select("survey_id")
      .eq("user_id", user.id)) as unknown as { data: { survey_id: string }[] | null };
    setCompletedIds(new Set((data ?? []).map((r) => r.survey_id)));
  }, [user]);

  useEffect(() => {
    void fetchSurveys();
    void checkCompleted();
  }, [fetchSurveys, checkCompleted]);

  const openSurvey = useCallback(async (survey: SurveyRow) => {
    setActiveSurvey(survey);
    setAnswers({});
    const { data } = (await supabase
      .from("survey_questions")
      .select("id, question_text, question_type, options, sort_order, required")
      .eq("survey_id", survey.id)
      .order("sort_order", { ascending: true })) as unknown as { data: QuestionRow[] | null };
    setQuestions(data ?? []);
  }, []);

  const handleSubmit = async () => {
    if (!activeSurvey) return;
    const payload: Record<string, unknown> = {};

    for (const q of questions) {
      const val = answers[q.id];
      if (q.required && (val === undefined || val === null || val === "" || (Array.isArray(val) && val.length === 0))) {
        notify.error(MSG.ACTION_ERROR, `Pytanie "${q.question_text}" jest wymagane`);
        return;
      }
      if (val !== undefined && val !== null) {
        payload[q.id] = val;
      }
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc("submit_survey", {
        _survey_id: activeSurvey.id,
        _answers: payload as Json,
      });
      if (error) throw error;
      notify.success(MSG.CREATED, "Ankieta została wysłana");
      setActiveSurvey(null);
      setCompletedIds((prev) => new Set(prev).add(activeSurvey.id));
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setSubmitting(false);
    }
  };

  const viewMyResponse = useCallback(async (survey: SurveyRow) => {
    setViewResponseSurvey(survey);
    setLoadingResponse(true);
    const [resData, resQuestions] = await Promise.all([
      supabase.rpc("get_user_survey_response", { _survey_id: survey.id }) as unknown as {
        data: UserResponseData[] | null;
      },
      supabase
        .from("survey_questions")
        .select("id, question_text, question_type, options, sort_order, required")
        .eq("survey_id", survey.id)
        .order("sort_order", { ascending: true }) as unknown as { data: QuestionRow[] | null },
    ]);
    setResponseData(resData.data?.[0]?.answers ?? {});
    setResponseQuestions(resQuestions.data ?? []);
    setLoadingResponse(false);
  }, []);

  const setAnswer = (questionId: string, value: string | string[] | number | null) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const renderQuestion = (q: QuestionRow) => {
    const val = answers[q.id];

    switch (q.question_type) {
      case "text":
        return (
          <Textarea
            value={(val as string) ?? ""}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            placeholder="Twoja odpowiedź…"
            rows={3}
          />
        );

      case "single_choice": {
        const options = Array.isArray(q.options) ? q.options : [];
        return (
          <RadioGroup value={(val as string) ?? ""} onValueChange={(v) => setAnswer(q.id, v)}>
            {options.map((opt) => (
              <div key={opt} className="flex items-center gap-2">
                <RadioGroupItem value={opt} id={`${q.id}-${opt}`} />
                <Label htmlFor={`${q.id}-${opt}`} className="cursor-pointer">
                  {opt}
                </Label>
              </div>
            ))}
          </RadioGroup>
        );
      }

      case "multiple_choice": {
        const options = Array.isArray(q.options) ? q.options : [];
        const selected = (val as string[]) ?? [];
        return (
          <div className="space-y-2">
            {options.map((opt) => (
              <div key={opt} className="flex items-center gap-2">
                <Checkbox
                  id={`${q.id}-${opt}`}
                  checked={selected.includes(opt)}
                  onCheckedChange={(checked) => {
                    const next = checked ? [...selected, opt] : selected.filter((s) => s !== opt);
                    setAnswer(q.id, next);
                  }}
                />
                <Label htmlFor={`${q.id}-${opt}`} className="cursor-pointer">
                  {opt}
                </Label>
              </div>
            ))}
          </div>
        );
      }

      case "rating":
        return <RatingInput value={(val as number) ?? null} onChange={(v) => setAnswer(q.id, v)} />;

      default:
        return null;
    }
  };

  if (loading) {
    return <LoadingState title="Ładowanie ankiet…" />;
  }

  const _availableSurveys = surveys.filter((s) => !completedIds.has(s.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ankiety"
        description="Dostępne ankiety do wypełnienia. Każdą ankietę możesz wypełnić tylko raz."
      />

      {surveys.length === 0 ? (
        <EmptyState title="Brak ankiet" description="Nie ma jeszcze żadnych dostępnych ankiet." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {surveys.map((survey) => {
            const isCompleted = completedIds.has(survey.id);
            return (
              <Card key={survey.id} className={isCompleted ? "opacity-70" : ""}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    {isCompleted ? (
                      <ClipboardCheck className="h-5 w-5 text-green-500" />
                    ) : (
                      <ClipboardList className="h-5 w-5" />
                    )}
                    {survey.title}
                  </CardTitle>
                  <CardDescription>{survey.description || "Brak opisu"}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                    {survey.starts_at && <span>Od: {formatTime(survey.starts_at)}</span>}
                    {survey.ends_at && <span>Do: {formatTime(survey.ends_at)}</span>}
                  </div>
                  <div className="flex items-center justify-between">
                    {isCompleted ? (
                      <Badge variant="outline" className="text-green-600">
                        Wypełniona
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Do wypełnienia</Badge>
                    )}
                    {!isCompleted && (
                      <Button size="sm" onClick={() => openSurvey(survey)}>
                        Wypełnij
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {surveys.filter((s) => completedIds.has(s.id)).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-5 w-5 text-green-500" />
              Wypełnione ankiety
            </CardTitle>
            <CardDescription>Kliknij ankietę, aby zobaczyć swoje odpowiedzi.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {surveys
                .filter((s) => completedIds.has(s.id))
                .map((survey) => (
                  <button
                    key={survey.id}
                    type="button"
                    onClick={() => viewMyResponse(survey)}
                    className="w-full flex items-center justify-between rounded-md border p-3 text-left hover:bg-muted/50 transition-colors"
                  >
                    <div>
                      <p className="font-medium text-sm">{survey.title}</p>
                      <p className="text-xs text-muted-foreground">Wypełniona</p>
                    </div>
                    <Badge variant="outline" className="text-green-600">
                      Zobacz odpowiedzi
                    </Badge>
                  </button>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Podgląd własnych odpowiedzi */}
      <Dialog
        open={!!viewResponseSurvey}
        onOpenChange={(open) => {
          if (!open) setViewResponseSurvey(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-green-500" />
              {viewResponseSurvey?.title}
            </DialogTitle>
            <DialogDescription>Twoje odpowiedzi na tę ankietę.</DialogDescription>
          </DialogHeader>

          {loadingResponse ? (
            <p className="text-sm text-muted-foreground">Ładowanie odpowiedzi…</p>
          ) : responseQuestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak pytań w tej ankiecie.</p>
          ) : (
            <div className="space-y-4">
              {responseQuestions.map((q, idx) => {
                const answer = responseData[q.id];
                const renderAnswer = () => {
                  if (answer === undefined || answer === null)
                    return <span className="italic text-muted-foreground">Brak odpowiedzi</span>;
                  if (q.question_type === "rating") {
                    const stars = answer as number;
                    return (
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-5 w-5 ${stars >= s ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`}
                          />
                        ))}
                      </div>
                    );
                  }
                  if (q.question_type === "multiple_choice") {
                    const selected = answer as string[];
                    return <span>{selected.join(", ")}</span>;
                  }
                  return <span>{answer as string}</span>;
                };
                return (
                  <div key={q.id} className="rounded-md border p-3">
                    <p className="text-sm font-medium mb-1">
                      {idx + 1}. {q.question_text}
                    </p>
                    <div className="text-sm text-muted-foreground">{renderAnswer()}</div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end pt-2 border-t">
            <Button variant="outline" onClick={() => setViewResponseSurvey(null)}>
              Zamknij
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!activeSurvey}
        onOpenChange={(open) => {
          if (!open) setActiveSurvey(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{activeSurvey?.title}</DialogTitle>
            <DialogDescription>{activeSurvey?.description}</DialogDescription>
          </DialogHeader>

          {activeSurvey && questions.length > 0 && (
            <div className="space-y-6">
              {questions.map((q, idx) => (
                <div key={q.id} className="space-y-2">
                  <div className="flex items-start gap-2">
                    <span className="text-sm font-medium">
                      {idx + 1}. {q.question_text}
                    </span>
                    {q.required && <span className="text-xs text-destructive">*</span>}
                  </div>
                  {q.question_type === "single_choice" || q.question_type === "multiple_choice" ? (
                    <p className="text-xs text-muted-foreground">
                      {q.question_type === "single_choice" ? "Wybierz jedną opcję" : "Wybierz jedną lub więcej opcji"}
                    </p>
                  ) : q.question_type === "rating" ? (
                    <p className="text-xs text-muted-foreground">Oceń w skali 1-5</p>
                  ) : null}
                  {renderQuestion(q)}
                </div>
              ))}

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setActiveSurvey(null)}>
                  Anuluj
                </Button>
                <Button onClick={handleSubmit} disabled={submitting}>
                  {submitting ? "Wysyłanie…" : "Wyślij ankietę"}
                </Button>
              </div>
            </div>
          )}

          {activeSurvey && questions.length === 0 && (
            <p className="text-sm text-muted-foreground">Ta ankieta nie zawiera pytań.</p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
