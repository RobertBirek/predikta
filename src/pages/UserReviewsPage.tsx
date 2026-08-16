import { useState, useEffect } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchUserReview, submitReview, type ReviewRow } from "@/features/reviews/api";
import { notify } from "@/features/shared/helpers/messages";

const RATINGS = [
  { value: 5, label: "5 — Świetnie" },
  { value: 4, label: "4 — Dobrze" },
  { value: 3, label: "3 — Średnio" },
  { value: 2, label: "2 — Słabo" },
  { value: 1, label: "1 — Bardzo słabo" },
];

export default function UserReviewsPage() {
  const { user } = useAuth();
  const [existing, setExisting] = useState<Partial<ReviewRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (!user) return;
    fetchUserReview(user.id)
      .then((r) => {
        if (r) {
          setExisting(r);
          setRating(r.rating);
          setTitle(r.title);
          setContent(r.content);
        }
      })
      .finally(() => setLoading(false));
  }, [user]);

  const handleSubmit = async () => {
    if (!content.trim()) return;
    if (!user) return;
    setSaving(true);
    try {
      await submitReview({ rating, title, content: content.trim(), user_id: user.id });
      notify.success("Opinia wysłana i czeka na akceptację");
      setExisting({ id: "temp", rating, title, content });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6">Ładowanie...</div>;

  return (
    <div>
      <PageHeader title="Moja opinia" description="Podziel się swoją opinią o aplikacji" />

      {existing?.id && (
        <SettingsSection title="Twoja opinia">
          <div className="rounded-lg border p-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-amber-400">
                {"★".repeat(existing.rating ?? 0)}
                {"☆".repeat(5 - (existing.rating ?? 0))}
              </span>
              <span className="text-sm font-medium">{existing.title}</span>
            </div>
            <p className="text-sm text-muted-foreground">{existing.content}</p>
            <p className="text-xs text-muted-foreground">Status: oczekuje na akceptację moderatora</p>
          </div>
        </SettingsSection>
      )}

      {!existing?.id && (
        <SettingsSection title="Dodaj opinię">
          <SettingsField id="rating" label="Ocena">
            <select
              id="rating"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {RATINGS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </SettingsField>
          <SettingsField id="title" label="Tytuł (opcjonalnie)">
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Krótki tytuł opinii"
            />
          </SettingsField>
          <SettingsField id="content" label="Treść opinii">
            <Textarea
              id="content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={5}
              placeholder="Napisz co sądzisz o aplikacji..."
            />
          </SettingsField>
          <Button onClick={handleSubmit} disabled={saving || !content.trim()}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Wyślij opinię
          </Button>
        </SettingsSection>
      )}
    </div>
  );
}
