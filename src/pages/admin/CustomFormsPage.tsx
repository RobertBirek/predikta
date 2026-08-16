import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, GripVertical } from "lucide-react";
import {
  fetchForms,
  createForm,
  saveForm,
  deleteForm as _deleteForm,
  fetchFormSubmissions,
  type CustomForm,
  type CustomFormField,
  type FormSubmission,
} from "@/features/custom-forms/api";
import { notify } from "@/features/shared/helpers/messages";

const FIELD_TYPES: { value: CustomFormField["type"]; label: string }[] = [
  { value: "text", label: "Tekst" },
  { value: "email", label: "Email" },
  { value: "textarea", label: "Tekst wieloliniowy" },
  { value: "select", label: "Lista wyboru" },
  { value: "checkbox", label: "Checkbox" },
];

function FormEditor({ form, onSave }: { form: CustomForm; onSave: () => void }) {
  const [fields, setFields] = useState<CustomFormField[]>(form.fields);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFields(form.fields);
  }, [form.fields]);

  const addField = () => {
    setFields([...fields, { name: `field_${fields.length + 1}`, label: "", type: "text", required: false }]);
  };

  const updateField = (idx: number, updates: Partial<CustomFormField>) => {
    setFields(fields.map((f, i) => (i === idx ? { ...f, ...updates } : f)));
  };

  const removeField = (idx: number) => {
    setFields(fields.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveForm(form.id, { ...form, fields });
      notify.success("Formularz zapisany");
      onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-4 space-y-4">
        <h3 className="text-sm font-semibold">Pola formularza</h3>
        {fields.map((f, idx) => (
          <div key={idx} className="flex items-start gap-2 rounded-lg border p-3">
            <GripVertical className="mt-2 h-5 w-5 text-muted-foreground shrink-0" />
            <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-2">
              <div>
                <label className="text-xs text-muted-foreground">Nazwa (slug)</label>
                <Input
                  size={1}
                  value={f.name}
                  onChange={(e) => updateField(idx, { name: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Etykieta</label>
                <Input
                  size={1}
                  value={f.label}
                  onChange={(e) => updateField(idx, { label: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Typ</label>
                <Select value={f.type} onValueChange={(v) => updateField(idx, { type: v as CustomFormField["type"] })}>
                  <SelectTrigger className="h-8 text-xs">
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
              <div className="flex items-center gap-2 pt-5">
                <Switch checked={f.required} onCheckedChange={(v) => updateField(idx, { required: v })} />
                <span className="text-xs">Wymagane</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive ml-auto"
                  onClick={() => removeField(idx)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            </div>
            {f.type === "select" && (
              <div className="col-span-full mt-2">
                <label className="text-xs text-muted-foreground">Opcje (każda w nowej linii)</label>
                <Textarea
                  value={(f.options ?? []).join("\n")}
                  onChange={(e) => updateField(idx, { options: e.target.value.split("\n").filter(Boolean) })}
                  rows={2}
                  className="text-xs"
                />
              </div>
            )}
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={addField}>
          <Plus className="mr-2 h-3 w-3" /> Dodaj pole
        </Button>
      </Card>
      <Button onClick={handleSave} disabled={saving}>
        Zapisz formularz
      </Button>
    </div>
  );
}

function SubmissionsTab({ formId }: { formId: string }) {
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  useEffect(() => {
    fetchFormSubmissions(formId).then((rows) =>
      setSubmissions(
        (rows ?? []).map((r) => ({
          id: r.id,
          form_id: r.form_id,
          data: r.data as Record<string, unknown>,
          created_at: r.created_at,
        })),
      ),
    );
  }, [formId]);

  return (
    <div className="space-y-2">
      {submissions.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4">Brak zgłoszeń.</p>
      ) : (
        submissions.map((s) => (
          <Card key={s.id} className="p-4">
            <p className="text-xs text-muted-foreground mb-2">{new Date(s.created_at).toLocaleString("pl-PL")}</p>
            <pre className="text-xs font-mono whitespace-pre-wrap">{JSON.stringify(s.data, null, 2)}</pre>
          </Card>
        ))
      )}
    </div>
  );
}

export default function CustomFormsPage() {
  const [forms, setForms] = useState<CustomForm[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");

  const load = () =>
    fetchForms().then((rows) =>
      setForms((rows ?? []).map((r) => ({ ...r, fields: r.fields as CustomFormField[] }) as CustomForm)),
    );
  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    if (!newName.trim() || !newSlug.trim()) return;
    await createForm({ name: newName.trim(), slug: newSlug.trim() });
    setNewName("");
    setNewSlug("");
    load();
    notify.success("Formularz utworzony");
  };

  const activeForm = forms.find((f) => f.id === activeId) ?? null;

  return (
    <div>
      <PageHeader title="Formularze niestandardowe" description="Twórz własne formularze i przeglądaj zgłoszenia" />

      <Card className="p-4 mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[150px]">
            <label className="text-xs text-muted-foreground mb-1 block">Nazwa</label>
            <Input placeholder="Formularz kontaktowy" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <div className="flex-1 min-w-[150px]">
            <label className="text-xs text-muted-foreground mb-1 block">Slug</label>
            <Input placeholder="formularz-kontaktowy" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} />
          </div>
          <Button onClick={handleCreate} disabled={!newName.trim() || !newSlug.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Utwórz
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="space-y-1">
          {forms.map((f) => (
            <button
              key={f.id}
              className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${activeId === f.id ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted"}`}
              onClick={() => setActiveId(f.id)}
            >
              {f.name}
            </button>
          ))}
        </div>

        <div className="md:col-span-3">
          {activeForm ? (
            <Tabs defaultValue="editor">
              <TabsList>
                <TabsTrigger value="editor">Edytor</TabsTrigger>
                <TabsTrigger value="submissions">Zgłoszenia</TabsTrigger>
              </TabsList>
              <TabsContent value="editor" className="mt-4">
                <FormEditor form={activeForm} onSave={load} />
              </TabsContent>
              <TabsContent value="submissions" className="mt-4">
                <SubmissionsTab formId={activeForm.id} />
              </TabsContent>
            </Tabs>
          ) : (
            <p className="text-sm text-muted-foreground py-8 text-center">Wybierz formularz z listy.</p>
          )}
        </div>
      </div>
    </div>
  );
}
