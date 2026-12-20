import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import {
  acceptLegalDocuments,
  getRequiredLegalAcceptanceState,
  legalDocumentLabel,
  legalDocumentPath,
  type LegalDocument,
} from "@/lib/legalDocumentsApi";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import SiteLinks from "@/components/SiteLinks";

export default function LegalAcceptancePage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);
  const [checkedUser, setCheckedUser] = useState<string>();
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [missingDocuments, setMissingDocuments] = useState<LegalDocument[]>([]);
  const [acceptedKeys, setAcceptedKeys] = useState<Set<string>>(new Set());

  const returnTo = useMemo(() => {
    const state = location.state as { from?: string } | null;
    return state?.from && state.from !== "/legal/accept" ? state.from : "/dashboard";
  }, [location.state]);

  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      if (!user) return;
      try {
        const state = await getRequiredLegalAcceptanceState(user.id);
        if (!cancelled) {
          setMissingDocuments(state.missingDocuments);
          setAcceptedKeys(new Set());
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setCheckedUser(user.id);
      }
    };
    setCheckedUser(undefined);
    setLoadError(false);
    fetchState();
    return () => {
      cancelled = true;
    };
  }, [user, attempt]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const allChecked = missingDocuments.length > 0 && missingDocuments.every((doc) => acceptedKeys.has(doc.id));

  const toggle = (documentId: string, checked: boolean) => {
    setAcceptedKeys((current) => {
      const next = new Set(current);
      if (checked) next.add(documentId);
      else next.delete(documentId);
      return next;
    });
  };

  const handleAccept = async () => {
    setSaving(true);
    try {
      await acceptLegalDocuments(user.id, missingDocuments);
      notify.success("Zgody zostały zapisane");
      navigate(returnTo, { replace: true });
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Akceptacja dokumentów</CardTitle>
          <CardDescription>
            Przed dalszym korzystaniem z aplikacji zaakceptuj aktualne wersje wymaganych dokumentów.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {checkedUser !== user.id ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : loadError ? (
            <ReadError what="stanu akceptacji dokumentów" retry={() => setAttempt((n) => n + 1)} />
          ) : missingDocuments.length === 0 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                Wszystkie wymagane dokumenty są zaakceptowane.
              </div>
              <Button onClick={() => navigate(returnTo, { replace: true })}>Przejdź dalej</Button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {missingDocuments.map((doc) => (
                  <div key={doc.id} className="flex items-start gap-3 rounded-md border p-3">
                    <Checkbox
                      id={`accept-${doc.id}`}
                      checked={acceptedKeys.has(doc.id)}
                      onCheckedChange={(checked) => toggle(doc.id, checked === true)}
                    />
                    <Label htmlFor={`accept-${doc.id}`} className="text-sm leading-6">
                      Akceptuję dokument{" "}
                      <Link
                        to={legalDocumentPath(doc.document_key)}
                        target="_blank"
                        className="text-primary underline underline-offset-4"
                      >
                        {legalDocumentLabel(doc.document_key)}
                      </Link>{" "}
                      w wersji {doc.version}.
                    </Label>
                  </div>
                ))}
              </div>
              <Button onClick={handleAccept} disabled={!allChecked || saving} className="w-full">
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Zapisz akceptację
              </Button>
            </>
          )}
          <SiteLinks />
        </CardContent>
      </Card>
    </div>
  );
}
