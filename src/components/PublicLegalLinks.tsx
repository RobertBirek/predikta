import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPublishedLegalDocuments, legalDocumentLabel, legalDocumentPath, type LegalDocument } from '@/lib/legalDocumentsApi';

type PublicLegalLinksProps = {
  placement: 'auth' | 'frontpage';
  className?: string;
};

export function PublicLegalLinks({ placement, className }: PublicLegalLinksProps) {
  const [documents, setDocuments] = useState<LegalDocument[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchDocuments = async () => {
      try {
        const published = await getPublishedLegalDocuments();
        const visible = published.filter((doc) => (
          placement === 'auth' ? doc.show_on_auth : doc.show_on_frontpage
        ));
        if (!cancelled) setDocuments(visible);
      } catch {
        if (!cancelled) setDocuments([]);
      }
    };
    fetchDocuments();
    return () => {
      cancelled = true;
    };
  }, [placement]);

  if (documents.length === 0) return null;

  return (
    <nav className={className ?? 'flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground'}>
      {documents.map((doc) => (
        <Link key={doc.id} to={legalDocumentPath(doc.document_key)} className="text-primary underline underline-offset-4">
          {legalDocumentLabel(doc.document_key)}
        </Link>
      ))}
    </nav>
  );
}
