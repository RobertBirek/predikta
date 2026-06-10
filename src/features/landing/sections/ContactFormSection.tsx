import { useState } from 'react';
import { submitContactForm } from '@/features/contact/api';

type ContactFormContent = {
  headline?: string;
  description?: string;
};

export default function ContactFormSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as ContactFormContent;
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) return;
    setLoading(true);
    setError('');
    try {
      await submitContactForm(form);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className={`py-24 ${className ?? ''}`}>
      <div className="container mx-auto max-w-xl px-4">
        {c.headline && <h2 className="text-3xl font-bold text-center tracking-tight">{c.headline}</h2>}
        {c.description && <p className="mt-3 text-center text-muted-foreground">{c.description}</p>}
        {done ? (
          <p className="mt-8 text-center text-lg text-primary font-medium">Dziękujemy! Odezwiemy się wkrótce.</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Imię i nazwisko" required className="rounded-md border border-input bg-background px-4 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <input name="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" required className="rounded-md border border-input bg-background px-4 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
            <input name="subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Temat" className="rounded-md border border-input bg-background px-4 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring w-full" />
            <textarea name="message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Wiadomość" required rows={5} className="rounded-md border border-input bg-background px-4 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring w-full resize-y" />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50">
              {loading ? 'Wysyłanie...' : 'Wyślij wiadomość'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
