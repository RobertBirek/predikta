import { supabase } from '@/integrations/supabase/client';

export type LegalDocumentKey = 'terms' | 'security_policy' | 'privacy_policy';
export type LegalDocumentStatus = 'draft' | 'published';

export type LegalDocument = {
  id: string;
  document_key: LegalDocumentKey;
  title: string;
  content_markdown: string;
  version: string;
  status: LegalDocumentStatus;
  is_required: boolean;
  show_on_auth: boolean;
  show_on_frontpage: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LegalAcceptanceState = {
  requiredDocuments: LegalDocument[];
  missingDocuments: LegalDocument[];
};

const LEGAL_DOCUMENT_COLUMNS = 'id, document_key, title, content_markdown, version, status, is_required, show_on_auth, show_on_frontpage, published_at, created_at, updated_at';
export const LEGAL_DOCUMENT_KEYS: LegalDocumentKey[] = ['terms', 'security_policy', 'privacy_policy'];

function byDocumentOrder(a: LegalDocument, b: LegalDocument) {
  const order: Record<LegalDocumentKey, number> = { terms: 0, security_policy: 1, privacy_policy: 2 };
  return order[a.document_key] - order[b.document_key];
}

export function legalDocumentPath(key: LegalDocumentKey) {
  if (key === 'terms') return '/terms';
  if (key === 'security_policy') return '/security-policy';
  return '/privacy-policy';
}

export function legalDocumentLabel(key: LegalDocumentKey) {
  if (key === 'terms') return 'Regulamin';
  if (key === 'security_policy') return 'Polityka bezpieczeństwa';
  return 'Polityka prywatności / RODO';
}

export async function getPublishedLegalDocuments() {
  const { data, error } = await supabase
    .from('legal_documents')
    .select(LEGAL_DOCUMENT_COLUMNS)
    .eq('status', 'published')
    .order('published_at', { ascending: false });

  if (error) throw error;

  const latest = new Map<LegalDocumentKey, LegalDocument>();
  for (const row of (data || []) as LegalDocument[]) {
    if (!latest.has(row.document_key)) latest.set(row.document_key, row);
  }
  return [...latest.values()].sort(byDocumentOrder);
}

export async function getPublishedLegalDocument(key: LegalDocumentKey) {
  const { data, error } = await supabase
    .from('legal_documents')
    .select(LEGAL_DOCUMENT_COLUMNS)
    .eq('document_key', key)
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data as LegalDocument | null;
}

export async function getAdminLegalDocuments() {
  const { data, error } = await supabase
    .from('legal_documents')
    .select(LEGAL_DOCUMENT_COLUMNS)
    .order('document_key')
    .order('status')
    .order('published_at', { ascending: false });

  if (error) throw error;
  return (data || []) as LegalDocument[];
}

export async function saveLegalDocumentDraft(input: {
  id?: string;
  document_key: LegalDocumentKey;
  title: string;
  content_markdown: string;
  version: string;
  is_required: boolean;
  show_on_auth: boolean;
  show_on_frontpage: boolean;
  userId?: string;
}) {
  const payload = {
    document_key: input.document_key,
    title: input.title,
    content_markdown: input.content_markdown,
    version: input.version,
    is_required: input.is_required,
    show_on_auth: input.show_on_auth,
    show_on_frontpage: input.show_on_frontpage,
    status: 'draft' as const,
    published_at: null,
    updated_by: input.userId ?? null,
    ...(input.userId ? { created_by: input.userId } : {}),
  };

  if (input.id) {
    const { error } = await supabase.from('legal_documents').update(payload).eq('id', input.id);
    if (error) throw error;
    return;
  }

  const { data: existingDraft, error: fetchError } = await supabase
    .from('legal_documents')
    .select('id')
    .eq('document_key', input.document_key)
    .eq('status', 'draft')
    .maybeSingle();
  if (fetchError) throw fetchError;

  if (existingDraft?.id) {
    const { error } = await supabase.from('legal_documents').update(payload).eq('id', existingDraft.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('legal_documents').insert(payload);
  if (error) throw error;
}

export async function publishLegalDocument(input: {
  document_key: LegalDocumentKey;
  title: string;
  content_markdown: string;
  version: string;
  is_required: boolean;
  show_on_auth: boolean;
  show_on_frontpage: boolean;
  draftId?: string;
  userId?: string;
}) {
  const { error } = await supabase.from('legal_documents').insert({
    document_key: input.document_key,
    title: input.title,
    content_markdown: input.content_markdown,
    version: input.version,
    is_required: input.is_required,
    show_on_auth: input.show_on_auth,
    show_on_frontpage: input.show_on_frontpage,
    status: 'published',
    published_at: new Date().toISOString(),
    created_by: input.userId ?? null,
    updated_by: input.userId ?? null,
  });
  if (error) throw error;

  if (input.draftId) {
    await supabase.from('legal_documents').delete().eq('id', input.draftId);
  }
}

export async function getRequiredLegalAcceptanceState(userId: string): Promise<LegalAcceptanceState> {
  const requiredDocuments = (await getPublishedLegalDocuments()).filter((doc) => doc.is_required);
  if (requiredDocuments.length === 0) return { requiredDocuments, missingDocuments: [] };

  const { data, error } = await supabase
    .from('legal_document_acceptances')
    .select('document_key, version')
    .eq('user_id', userId)
    .in('document_key', requiredDocuments.map((doc) => doc.document_key));

  if (error) throw error;

  const accepted = new Set((data || []).map((row) => `${row.document_key}:${row.version}`));
  const missingDocuments = requiredDocuments.filter((doc) => !accepted.has(`${doc.document_key}:${doc.version}`));
  return { requiredDocuments, missingDocuments };
}

export async function acceptLegalDocuments(userId: string, documents: LegalDocument[]) {
  if (documents.length === 0) return;

  const userAgent = typeof navigator === 'undefined' ? null : navigator.userAgent;
  const { error } = await supabase.from('legal_document_acceptances').upsert(
    documents.map((doc) => ({
      user_id: userId,
      document_id: doc.id,
      document_key: doc.document_key,
      version: doc.version,
      user_agent: userAgent,
    })),
    { onConflict: 'user_id,document_key,version' },
  );

  if (error) throw error;
}
