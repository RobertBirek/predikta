import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { notify, MSG } from "@/features/shared/helpers/messages";
import type { SurveyRow, QuestionRow, QuestionForm, SurveyForm, QuestionType } from "@/features/surveys/types";
import { QUESTION_TYPES, emptySurveyForm } from "@/features/surveys/types";

export function SurveyEditor({
  open,
  onOpenChange,
  survey,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  survey?: SurveyRow | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<SurveyForm>(emptySurveyForm);
  const [questions, setQuestions] = useState<QuestionForm[]>([]);
  const [saving, setSaving] = useState(false);
  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [editingQIndex, setEditingQIndex] = useState<number | null>(null);
  const [qForm, setQForm] = useState<QuestionForm>({
    question_text: "",
    question_type: "text",
    options: [],
    required: true,
    sort_order: 0,
  });
  const [optionInput, setOptionInput] = useState("");

  const isEdit = !!survey;

  useEffect(() => {
    if (!open) return;
    if (survey) {
      setForm({
        title: survey.title,
        description: survey.description,
        is_active: survey.is_active,
        starts_at: survey.starts_at ?? "",
        ends_at: survey.ends_at ?? "",
      });
      void loadQuestions(survey.id);
    } else {
      setForm(emptySurveyForm);
      setQuestions([]);
    }
  }, [open, survey]);

  const loadQuestions = async (surveyId: string) => {
    const { data } = (await supabase
      .from("survey_questions")
      .select("id, question_text, question_type, options, sort_order, required")
      .eq("survey_id", surveyId)
      .order("sort_order", { ascending: true })) as unknown as { data: QuestionRow[] | null };
    setQuestions(
      (data ?? []).map((q) => ({
        question_text: q.question_text,
        question_type: q.question_type,
        options: Array.isArray(q.options) ? q.options : [],
        required: q.required,
        sort_order: q.sort_order,
      })),
    );
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      notify.error(MSG.ACTION_ERROR, "Tytuł ankiety jest wymagany");
      return;
    }
    setSaving(true);
    try {
      if (isEdit && survey) {
        const { error } = await supabase
          .from("surveys")
          .update({
            title: form.title.trim(),
            description: form.description.trim(),
            is_active: form.is_active,
            starts_at: form.starts_at || null,
            ends_at: form.ends_at || null,
          })
          .eq("id", survey.id);
        if (error) throw error;

        const { data: existing } = (await supabase
          .from("survey_questions")
          .select("id, sort_order")
          .eq("survey_id", survey.id)) as unknown as { data: { id: string; sort_order: number }[] | null };

        if (existing) {
          const keptCount = questions.length;
          const toDelete = existing.filter((e) => e.sort_order >= keptCount);
          if (toDelete.length > 0) {
            await supabase
              .from("survey_questions")
              .delete()
              .in(
                "id",
                toDelete.map((d) => d.id),
              );
          }
        }

        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          const { data: match } = existing
            ? ((await supabase
                .from("survey_questions")
                .select("id")
                .eq("survey_id", survey.id)
                .eq("sort_order", i)
                .single()) as unknown as { data: { id: string } | null })
            : { data: null };

          const payload = {
            survey_id: survey.id,
            question_text: q.question_text,
            question_type: q.question_type,
            options: q.question_type === "single_choice" || q.question_type === "multiple_choice" ? q.options : [],
            sort_order: i,
            required: q.required,
          };

          if (match) {
            await supabase.from("survey_questions").update(payload).eq("id", match.id);
          } else {
            await supabase.from("survey_questions").insert(payload);
          }
        }

        if (form.is_active && !survey.is_active) {
          void supabase.functions.invoke("survey-notify", {
            body: { survey_id: survey.id },
          });
        }
        notify.success(MSG.SAVED, "Ankieta zaktualizowana");
      } else {
        const { data: newSurvey, error: createError } = (await supabase
          .from("surveys")
          .insert({
            title: form.title.trim(),
            description: form.description.trim(),
            is_active: form.is_active,
            starts_at: form.starts_at || null,
            ends_at: form.ends_at || null,
          })
          .select("id")
          .single()) as unknown as { data: { id: string } | null; error: unknown };
        if (createError) throw createError;

        if (newSurvey && questions.length > 0) {
          const inserts = questions.map((q, i) => ({
            survey_id: newSurvey.id,
            question_text: q.question_text,
            question_type: q.question_type,
            options: q.question_type === "single_choice" || q.question_type === "multiple_choice" ? q.options : [],
            sort_order: i,
            required: q.required,
          }));
          const { error: qError } = await supabase.from("survey_questions").insert(inserts as never);
          if (qError) throw qError;
        }

        if (form.is_active && newSurvey) {
          void supabase.functions.invoke("survey-notify", {
            body: { survey_id: newSurvey.id },
          });
        }
        notify.success(MSG.CREATED, "Ankieta utworzona");
      }
      onOpenChange(false);
      onSaved();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setSaving(false);
    }
  };

  const openQuestionDialog = (index: number | null) => {
    if (index !== null) {
      setQForm({ ...questions[index] });
      setEditingQIndex(index);
    } else {
      setQForm({ question_text: "", question_type: "text", options: [], required: true, sort_order: questions.length });
      setEditingQIndex(null);
    }
    setOptionInput("");
    setQuestionDialogOpen(true);
  };

  const saveQuestion = () => {
    if (!qForm.question_text.trim()) {
      notify.error(MSG.ACTION_ERROR, "Treść pytania jest wymagana");
      return;
    }
    if (
      (qForm.question_type === "single_choice" || qForm.question_type === "multiple_choice") &&
      qForm.options.length === 0
    ) {
      notify.error(MSG.ACTION_ERROR, "Dodaj przynajmniej jedną opcję wyboru");
      return;
    }
    const updated = [...questions];
    const payload = { ...qForm, question_text: qForm.question_text.trim() };
    if (editingQIndex !== null) {
      updated[editingQIndex] = { ...updated[editingQIndex], ...payload };
    } else {
      updated.push({ ...payload, sort_order: updated.length });
    }
    setQuestions(updated);
    setQuestionDialogOpen(false);
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const updated = [...questions];
    [updated[index], updated[target]] = [updated[target], updated[index]];
    setQuestions(updated);
  };

  const addOption = () => {
    const val = optionInput.trim();
    if (!val) return;
    if (qForm.options.includes(val)) {
      notify.error(MSG.ACTION_ERROR, "Ta opcja już istnieje");
      return;
    }
    setQForm((prev) => ({ ...prev, options: [...prev.options, val] }));
    setOptionInput("");
  };

  const removeOption = (opt: string) => {
    setQForm((prev) => ({ ...prev, options: prev.options.filter((o) => o !== opt) }));
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edytuj ankietę" : "Nowa ankieta"}</DialogTitle>
            <DialogDescription>
              {isEdit ? "Zmień ustawienia ankiety i zarządzaj pytaniami." : "Utwórz nową ankietę i dodaj pytania."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>
                Tytuł <span className="text-destructive">*</span>
              </Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Nazwa ankiety"
              />
            </div>

            <div className="space-y-2">
              <Label>Opis</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Krótki opis ankiety…"
                rows={2}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Początek (opcjonalnie)</Label>
                <Input
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Koniec (opcjonalnie)</Label>
                <Input
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))} />
              <Label>Ankieta aktywna (widoczna dla użytkowników)</Label>
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Pytania</Label>
                <Button size="sm" variant="outline" onClick={() => openQuestionDialog(null)}>
                  <Plus className="mr-1 h-4 w-4" /> Dodaj pytanie
                </Button>
              </div>

              {questions.length === 0 ? (
                <p className="text-sm text-muted-foreground">Brak pytań. Dodaj pierwsze pytanie.</p>
              ) : (
                <div className="space-y-2">
                  {questions.map((q, idx) => (
                    <div key={idx} className="flex items-start gap-2 rounded-md border p-3">
                      <div className="flex flex-col gap-0.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, -1)}
                          disabled={idx === 0}
                          className="disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, 1)}
                          disabled={idx === questions.length - 1}
                          className="disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">
                          {idx + 1}. {q.question_text}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" className="text-[10px]">
                            {QUESTION_TYPES.find((t) => t.value === q.question_type)?.label}
                          </Badge>
                          {q.required && (
                            <Badge variant="outline" className="text-[10px]">
                              Wymagane
                            </Badge>
                          )}
                          {(q.question_type === "single_choice" || q.question_type === "multiple_choice") && (
                            <span className="text-[10px] text-muted-foreground">{q.options.length} opcji</span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1 flex-shrink-0">
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openQuestionDialog(idx)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          onClick={() => removeQuestion(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Anuluj
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Zapisywanie…" : isEdit ? "Zapisz zmiany" : "Utwórz ankietę"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={questionDialogOpen} onOpenChange={setQuestionDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingQIndex !== null ? "Edytuj pytanie" : "Nowe pytanie"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>
                Treść pytania <span className="text-destructive">*</span>
              </Label>
              <Input
                value={qForm.question_text}
                onChange={(e) => setQForm((f) => ({ ...f, question_text: e.target.value }))}
                placeholder="Treść pytania…"
              />
            </div>

            <div className="space-y-2">
              <Label>Typ pytania</Label>
              <Select
                value={qForm.question_type}
                onValueChange={(v: QuestionType) => setQForm((f) => ({ ...f, question_type: v, options: [] }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUESTION_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(qForm.question_type === "single_choice" || qForm.question_type === "multiple_choice") && (
              <div className="space-y-2">
                <Label>Opcje wyboru</Label>
                <div className="flex gap-2">
                  <Input
                    value={optionInput}
                    onChange={(e) => setOptionInput(e.target.value)}
                    placeholder="Nowa opcja…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addOption();
                      }
                    }}
                  />
                  <Button variant="outline" onClick={addOption} type="button">
                    Dodaj
                  </Button>
                </div>
                {qForm.options.length > 0 ? (
                  <div className="space-y-1">
                    {qForm.options.map((opt) => (
                      <div
                        key={opt}
                        className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm"
                      >
                        <span>{opt}</span>
                        <button
                          type="button"
                          onClick={() => removeOption(opt)}
                          className="text-destructive hover:text-destructive/80"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Dodaj przynajmniej jedną opcję.</p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <Switch checked={qForm.required} onCheckedChange={(v) => setQForm((f) => ({ ...f, required: v }))} />
              <Label>Pytanie wymagane</Label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setQuestionDialogOpen(false)}>
                Anuluj
              </Button>
              <Button onClick={saveQuestion}>Zapisz pytanie</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
