import { useState } from "react";
import { subscribeToNewsletter } from "@/features/newsletter/api";

type NewsletterContent = {
  headline?: string;
  description?: string;
  buttonText?: string;
  placeholder?: string;
};

export default function NewsletterSection({ content }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as NewsletterContent;
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError("");
    try {
      await subscribeToNewsletter(email.trim());
      setDone(true);
    } catch {
      setError("Nie udało się zapisać adresu. Spróbuj ponownie.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="py-24 bg-muted/30">
      <div className="container mx-auto max-w-xl px-4 text-center">
        {c.headline && <h2 className="text-3xl font-bold tracking-tight">{c.headline}</h2>}
        {c.description && <p className="mt-3 text-muted-foreground">{c.description}</p>}
        {done ? (
          <p role="status" className="mt-6 text-lg text-primary font-medium">
            Sprawdź pocztę i potwierdź nowy zapis w ciągu 24 godzin.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <input
              type="email"
              aria-label="Adres e-mail do newslettera"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={c.placeholder ?? "Twój email"}
              className="min-w-0 flex-auto rounded-md border border-input bg-background px-4 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              required
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? "..." : (c.buttonText ?? "Zapisz się")}
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
