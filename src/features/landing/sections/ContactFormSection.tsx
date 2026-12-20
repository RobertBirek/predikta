import { useState } from "react";
import { submitContactForm } from "@/features/contact/api";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type ContactFormContent = {
  headline?: string;
  description?: string;
};

export default function ContactFormSection({
  content,
  className,
}: {
  content: Record<string, unknown>;
  className?: string;
}) {
  const c = content as unknown as ContactFormContent;
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) return;
    setLoading(true);
    setError("");
    try {
      await submitContactForm(form);
      setDone(true);
    } catch {
      setError("Nie udało się wysłać wiadomości. Sprawdź dane i spróbuj ponownie.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className={`py-24 ${className ?? ""}`}>
      <div className="container mx-auto max-w-xl px-4">
        {c.headline && <h2 className="text-3xl font-bold text-center tracking-tight">{c.headline}</h2>}
        {c.description && <p className="mt-3 text-center text-muted-foreground">{c.description}</p>}
        {done ? (
          <p role="status" className="mt-8 text-center text-lg text-primary font-medium">
            Dziękujemy! Odezwiemy się wkrótce.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-8 space-y-4 text-sm">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1">
                Imię i nazwisko
                <Input
                  name="name"
                  autoComplete="name"
                  maxLength={120}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>
              <label className="grid min-w-0 gap-1">
                Adres e-mail
                <Input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </label>
            </div>
            <label className="grid gap-1">
              Temat (opcjonalnie)
              <Input
                name="subject"
                maxLength={200}
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </label>
            <label className="grid gap-1">
              Wiadomość
              <Textarea
                name="message"
                maxLength={10000}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                required
                rows={5}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? "Wysyłanie..." : "Wyślij wiadomość"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
