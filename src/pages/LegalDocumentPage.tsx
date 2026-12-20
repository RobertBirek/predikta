import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MarkdownContent } from "@/components/MarkdownContent";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaLogo } from "@/components/brand/PrediktaLogo";
import { getPublishedLegalDocument, type LegalDocument, type LegalDocumentKey } from "@/lib/legalDocumentsApi";

type LegalDocumentPageProps = {
  documentKey: LegalDocumentKey;
};

export default function LegalDocumentPage({ documentKey }: LegalDocumentPageProps) {
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDocument(null);
    setError(false);
    const fetchDocument = async () => {
      try {
        const data = await getPublishedLegalDocument(documentKey);
        if (!cancelled) setDocument(data);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchDocument();
    return () => {
      cancelled = true;
    };
  }, [documentKey, attempt]);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Link to="/login" className="flex items-center gap-3">
            {horizontalLogo ? (
              <img src={horizontalLogo} alt={appName} className="h-9 object-contain" loading="lazy" />
            ) : squareLogo ? (
              <img src={squareLogo} alt={appName} className="h-9 w-9 object-contain" loading="lazy" />
            ) : (
              <PrediktaLogo size={26} textClassName="text-base font-semibold" alt={appName} />
            )}
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link to="/login">
              <ArrowLeft className="mr-2 h-4 w-4" /> Logowanie
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle>{document?.title ?? "Dokument"}</CardTitle>
            {document?.version && (
              <p className="text-sm text-muted-foreground">
                Wersja {document.version}
                {document.published_at
                  ? `, opublikowano ${new Date(document.published_at).toLocaleDateString("pl-PL")}`
                  : ""}
              </p>
            )}
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <ReadError what="treści dokumentu" retry={() => setAttempt((n) => n + 1)} />
            ) : document ? (
              <MarkdownContent content={document.content_markdown} />
            ) : (
              <p className="text-sm text-muted-foreground">Dokument nie jest jeszcze opublikowany.</p>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
