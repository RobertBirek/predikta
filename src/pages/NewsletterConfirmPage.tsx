import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { confirmSubscription } from "@/features/newsletter/api";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NewsletterConfirmPage() {
  const { token: legacy } = useParams<{ token: string }>();
  const [token] = useState(() => window.location.hash.slice(1) || legacy);
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return;
    }
    window.history.replaceState(window.history.state, "", "/newsletter/confirm");
    let active = true;
    queueMicrotask(() => {
      if (active)
        void confirmSubscription(token)
          .then(() => active && setStatus("success"))
          .catch(() => active && setStatus("error"));
    });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center space-y-4 max-w-sm mx-auto p-8">
        {status === "loading" && <p className="text-muted-foreground">Potwierdzanie subskrypcji...</p>}
        {status === "success" && (
          <>
            <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto" />
            <h1 className="text-2xl font-bold">Subskrypcja potwierdzona!</h1>
            <p className="text-muted-foreground">Dziękujemy. Twój adres email został potwierdzony.</p>
          </>
        )}
        {status === "error" && (
          <>
            <XCircle className="h-16 w-16 text-destructive mx-auto" />
            <h1 className="text-2xl font-bold">Błąd potwierdzenia</h1>
            <p className="text-muted-foreground">Nie udało się potwierdzić subskrypcji. Link mógł wygasnąć.</p>
          </>
        )}
        <Button asChild>
          <Link to="/">Strona główna</Link>
        </Button>
      </div>
    </div>
  );
}
