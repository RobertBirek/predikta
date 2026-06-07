import { useEffect, useMemo, useState } from 'react';
import { FileCheck2, Loader2, Save, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { MarkdownContent } from '@/components/MarkdownContent';
import { useAuth } from '@/contexts/AuthContext';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { notify, MSG } from '@/features/shared/helpers/messages';
import {
  getAdminLegalDocuments,
  LEGAL_DOCUMENT_KEYS,
  legalDocumentLabel,
  publishLegalDocument,
  saveLegalDocumentDraft,
  type LegalDocument,
  type LegalDocumentKey,
} from '@/lib/legalDocumentsApi';

type LegalDocumentForm = {
  title: string;
  version: string;
  content_markdown: string;
  is_required: boolean;
  show_on_auth: boolean;
  show_on_frontpage: boolean;
};

const DOCUMENT_KEYS: LegalDocumentKey[] = LEGAL_DOCUMENT_KEYS;

const EMPTY_FORM: LegalDocumentForm = {
  title: '',
  version: '1.0.0',
  content_markdown: '',
  is_required: true,
  show_on_auth: true,
  show_on_frontpage: true,
};

function newestPublished(documents: LegalDocument[], key: LegalDocumentKey) {
  return documents.find((doc) => doc.document_key === key && doc.status === 'published') ?? null;
}

function draftFor(documents: LegalDocument[], key: LegalDocumentKey) {
  return documents.find((doc) => doc.document_key === key && doc.status === 'draft') ?? null;
}

function formFromDocument(document: LegalDocument | null, key: LegalDocumentKey): LegalDocumentForm {
  if (!document) {
    return {
      ...EMPTY_FORM,
      title: legalDocumentLabel(key),
      content_markdown: `# ${legalDocumentLabel(key)}\n\n`,
    };
  }
  return {
    title: document.title,
    version: document.version,
    content_markdown: document.content_markdown,
    is_required: document.is_required,
    show_on_auth: document.show_on_auth,
    show_on_frontpage: document.show_on_frontpage,
  };
}

export default function LegalDocumentsSettingsPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<LegalDocument[]>([]);
  const [activeKey, setActiveKey] = useState<LegalDocumentKey>('terms');
  const [form, setForm] = useState<LegalDocumentForm>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const activeDraft = useMemo(() => draftFor(documents, activeKey), [documents, activeKey]);
  const activePublished = useMemo(() => newestPublished(documents, activeKey), [documents, activeKey]);

  const loadDocuments = async () => {
    const data = await getAdminLegalDocuments();
    setDocuments(data);
    setLoading(false);
  };

  useEffect(() => {
    loadDocuments().catch((error) => {
      setLoading(false);
      notify.error(MSG.LOAD_ERROR, error instanceof Error ? error.message : undefined);
    });
  }, []);

  useEffect(() => {
    setForm(formFromDocument(activeDraft ?? activePublished, activeKey));
  }, [activeDraft, activePublished, activeKey]);

  const updateForm = <K extends keyof LegalDocumentForm>(key: K, value: LegalDocumentForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const validate = () => {
    if (!form.title.trim()) return 'Tytuł jest wymagany.';
    if (!form.version.trim()) return 'Wersja jest wymagana.';
    if (!form.content_markdown.trim()) return 'Treść dokumentu jest wymagana.';
    return null;
  };

  const handleSaveDraft = async () => {
    const validationError = validate();
    if (validationError) {
      notify.error(MSG.SAVE_ERROR, validationError);
      return;
    }

    setSaving(true);
    try {
      await saveLegalDocumentDraft({
        id: activeDraft?.id,
        document_key: activeKey,
        title: form.title.trim(),
        version: form.version.trim(),
        content_markdown: form.content_markdown,
        is_required: form.is_required,
        show_on_auth: form.show_on_auth,
        show_on_frontpage: form.show_on_frontpage,
        userId: user?.id,
      });
      notify.success(MSG.SAVED);
      await loadDocuments();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const validationError = validate();
    if (validationError) {
      notify.error(MSG.SAVE_ERROR, validationError);
      return;
    }

    setPublishing(true);
    try {
      await publishLegalDocument({
        document_key: activeKey,
        title: form.title.trim(),
        version: form.version.trim(),
        content_markdown: form.content_markdown,
        is_required: form.is_required,
        show_on_auth: form.show_on_auth,
        show_on_frontpage: form.show_on_frontpage,
        draftId: activeDraft?.id,
        userId: user?.id,
      });
      notify.success('Dokument opublikowany');
      await loadDocuments();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setPublishing(false);
    }
  };

  if (loading) return <LoadingState title="Ładowanie dokumentów" />;

  return (
    <div className="space-y-6">
      <SettingsSection title="Dokumenty prawne" description="Regulamin, polityka bezpieczeństwa i dokument RODO publikowane dla użytkowników aplikacji.">
        <Tabs value={activeKey} onValueChange={(value) => setActiveKey(value as LegalDocumentKey)}>
          <TabsList>
            {DOCUMENT_KEYS.map((key) => (
              <TabsTrigger key={key} value={key}>{legalDocumentLabel(key)}</TabsTrigger>
            ))}
          </TabsList>

          {DOCUMENT_KEYS.map((key) => {
            const published = newestPublished(documents, key);
            const draft = draftFor(documents, key);
            return (
              <TabsContent key={key} value={key} className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={published ? 'secondary' : 'outline'}>
                    {published ? `Opublikowano ${published.version}` : 'Brak publikacji'}
                  </Badge>
                  {draft && <Badge variant="outline">Szkic {draft.version}</Badge>}
                  {published?.published_at && (
                    <span className="text-xs text-muted-foreground">
                      {new Date(published.published_at).toLocaleString('pl-PL')}
                    </span>
                  )}
                </div>

                <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                      <div className="space-y-2">
                        <Label htmlFor="legal-title">Tytuł</Label>
                        <Input id="legal-title" value={form.title} onChange={(event) => updateForm('title', event.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="legal-version">Wersja</Label>
                        <Input id="legal-version" value={form.version} onChange={(event) => updateForm('version', event.target.value)} />
                      </div>
                    </div>

                    <div className="grid gap-3">
                      <div className="flex items-center gap-3 rounded-md border p-3">
                        <Switch checked={form.is_required} onCheckedChange={(checked) => updateForm('is_required', checked)} id="legal-required" />
                        <Label htmlFor="legal-required" className="text-sm">Wymagaj akceptacji tej wersji od użytkowników</Label>
                      </div>
                      <div className="flex items-center gap-3 rounded-md border p-3">
                        <Switch checked={form.show_on_auth} onCheckedChange={(checked) => updateForm('show_on_auth', checked)} id="legal-show-auth" />
                        <Label htmlFor="legal-show-auth" className="text-sm">Pokazuj link przy logowaniu i rejestracji</Label>
                      </div>
                      <div className="flex items-center gap-3 rounded-md border p-3">
                        <Switch checked={form.show_on_frontpage} onCheckedChange={(checked) => updateForm('show_on_frontpage', checked)} id="legal-show-frontpage" />
                        <Label htmlFor="legal-show-frontpage" className="text-sm">Pokazuj link użytkownikowi na ekranie wejściowym</Label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="legal-content">Treść Markdown</Label>
                      <Textarea
                        id="legal-content"
                        value={form.content_markdown}
                        onChange={(event) => updateForm('content_markdown', event.target.value)}
                        rows={18}
                        className="font-mono text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={handleSaveDraft} disabled={saving || publishing}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Zapisz szkic
                      </Button>
                      <Button type="button" onClick={handlePublish} disabled={saving || publishing}>
                        {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Opublikuj wersję
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-md border">
                    <div className="border-b p-4">
                      <h3 className="flex items-center gap-2 text-base font-semibold"><FileCheck2 className="h-4 w-4" /> Podgląd</h3>
                      <p className="mt-1 text-sm text-muted-foreground">Renderowane bez obsługi surowego HTML.</p>
                    </div>
                    <div className="max-h-[620px] overflow-auto p-4">
                      <MarkdownContent content={form.content_markdown || 'Brak treści.'} />
                    </div>
                  </div>
                </div>
              </TabsContent>
            );
          })}
        </Tabs>
      </SettingsSection>
    </div>
  );
}
