import { useState, useEffect } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { FormActions } from "@/features/shared/forms/FormActions";
import { fetchAutoReplyTemplate, saveAutoReplyTemplate } from "@/features/contact/api";
import { notify } from "@/features/shared/helpers/messages";

export default function AutoReplySettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subject, setSubject] = useState("Dziękujemy za kontakt");
  const [body, setBody] = useState("Otrzymaliśmy Twoją wiadomość. Odpowiemy najszybciej jak to możliwe.");
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    fetchAutoReplyTemplate().then((t) => {
      if (t) {
        setSubject(t.subject);
        setBody(t.body);
        setIsActive(t.is_active);
      }
      setLoading(false);
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveAutoReplyTemplate({ subject, body, is_active: isActive });
      notify.success("Auto-reply zapisany");
    } catch {
      notify.error("Błąd zapisu");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie ustawień..." />;

  return (
    <div>
      <PageHeader title="Auto-reply" description="Skonfiguruj automatyczną odpowiedź email na zgłoszenia kontaktowe." />
      <Card className="max-w-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Switch id="active" checked={isActive} onCheckedChange={setIsActive} />
          <Label htmlFor="active">Auto-reply aktywny</Label>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reply-subject">Temat</Label>
          <Input id="reply-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="reply-body">Treść</Label>
          <Textarea id="reply-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6} />
        </div>
        <FormActions
          submitLabel="Zapisz"
          loading={saving}
          onSubmit={handleSave}
          onCancel={() => {}}
          submitType="button"
        />
      </Card>
    </div>
  );
}
