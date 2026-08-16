import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormActions } from "@/features/shared/forms/FormActions";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { useBlogCategories } from "@/features/landing/hooks/useBlog";
import { fetchBlogPost, createBlogPost, updateBlogPost } from "@/features/landing/apiBlog";
import { notify } from "@/features/shared/helpers/messages";

export default function BlogFormPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === "new" || !id;
  const { data: categories } = useBlogCategories();

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    slug: "",
    excerpt: "",
    content: "",
    featured_image: "",
    author: "",
    category_id: "",
    is_published: false,
  });

  useEffect(() => {
    if (isNew) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchBlogPost(id!)
      .then((post) => {
        if (post) {
          setForm({
            title: post.title,
            slug: post.slug,
            excerpt: post.excerpt,
            content: post.content,
            featured_image: post.featured_image,
            author: post.author,
            category_id: post.category_id ?? "",
            is_published: post.is_published,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [id, isNew]);

  const update = (key: string, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const generateSlug = (title: string) => {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  };

  const handleTitleChange = (value: string) => {
    update("title", value);
    if (isNew || !form.slug) {
      update("slug", generateSlug(value));
    }
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.slug.trim()) {
      notify.error("Tytuł i slug są wymagane");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        category_id: form.category_id || null,
      };

      if (isNew) {
        await createBlogPost(payload as Parameters<typeof createBlogPost>[0]);
        notify.success("Post utworzony");
      } else {
        await updateBlogPost(id!, payload);
        notify.success("Post zaktualizowany");
      }
      navigate("/admin/blog");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie posta" />;

  return (
    <div>
      <PageHeader
        title={isNew ? "Nowy wpis" : "Edycja wpisu"}
        description={isNew ? "Dodaj nowy wpis blogowy" : "Edytuj istniejący wpis"}
      />

      <SettingsSection title="Treść wpisu">
        <SettingsField id="title" label="Tytuł" hint="Tytuł wpisu widoczny publicznie">
          <Input id="title" value={form.title} onChange={(e) => handleTitleChange(e.target.value)} />
        </SettingsField>

        <SettingsField id="slug" label="Slug" hint="Unikalny identyfikator w URL (np. 'nowy-produkt')">
          <Input id="slug" value={form.slug} onChange={(e) => update("slug", e.target.value)} />
        </SettingsField>

        <SettingsField id="excerpt" label="Krótki opis" hint="Wyświetlany na liście wpisów">
          <Textarea id="excerpt" value={form.excerpt} onChange={(e) => update("excerpt", e.target.value)} rows={3} />
        </SettingsField>

        <SettingsField id="content" label="Treść (Markdown)" hint="Treść wpisu w formacie Markdown">
          <Textarea
            id="content"
            value={form.content}
            onChange={(e) => update("content", e.target.value)}
            rows={16}
            className="font-mono text-sm"
          />
        </SettingsField>

        <SettingsField id="featured_image" label="Obrazek wyróżniający" hint="URL obrazu">
          <Input
            id="featured_image"
            value={form.featured_image}
            onChange={(e) => update("featured_image", e.target.value)}
          />
          {form.featured_image && (
            <img src={form.featured_image} alt="Podgląd" className="mt-2 h-32 w-auto rounded border object-cover" />
          )}
        </SettingsField>

        <div className="grid gap-4 sm:grid-cols-3">
          <SettingsField id="author" label="Autor">
            <Input id="author" value={form.author} onChange={(e) => update("author", e.target.value)} />
          </SettingsField>

          <SettingsField id="category_id" label="Kategoria">
            <Select value={form.category_id} onValueChange={(v) => update("category_id", v)}>
              <SelectTrigger id="category_id">
                <SelectValue placeholder="Brak kategorii" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Brak kategorii</SelectItem>
                {(categories ?? []).map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>

          <div className="flex items-end pb-2">
            <div className="flex items-center gap-2">
              <Switch
                id="is_published"
                checked={form.is_published}
                onCheckedChange={(v) => update("is_published", v)}
              />
              <label htmlFor="is_published" className="text-sm">
                {form.is_published ? "Opublikowany" : "Szkic"}
              </label>
            </div>
          </div>
        </div>

        <FormActions
          submitLabel={isNew ? "Utwórz wpis" : "Zapisz zmiany"}
          onCancel={() => navigate("/admin/blog")}
          loading={saving}
          onSubmit={handleSave}
          submitType="button"
        />
      </SettingsSection>
    </div>
  );
}
