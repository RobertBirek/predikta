type ContactContent = {
  headline?: string;
  description?: string;
  email?: string;
  phone?: string;
  address?: string;
};

export default function ContactSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as ContactContent;

  return (
    <section className={`py-24 bg-muted/30 ${className ?? ''}`}>
      <div className="container mx-auto max-w-4xl px-4">
        {c.headline && (
          <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-4 max-w-xl text-center text-lg text-muted-foreground">{c.description}</p>
        )}
        <div className="mt-12 grid gap-8 md:grid-cols-3">
          {c.email && (
            <div className="rounded-xl border bg-card p-6 text-center shadow-sm">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
              </div>
              <p className="text-sm font-medium">Email</p>
              <p className="mt-1 text-sm text-muted-foreground">{c.email}</p>
            </div>
          )}
          {c.phone && (
            <div className="rounded-xl border bg-card p-6 text-center shadow-sm">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
              </div>
              <p className="text-sm font-medium">Telefon</p>
              <p className="mt-1 text-sm text-muted-foreground">{c.phone}</p>
            </div>
          )}
          {c.address && (
            <div className="rounded-xl border bg-card p-6 text-center shadow-sm">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </div>
              <p className="text-sm font-medium">Adres</p>
              <p className="mt-1 text-sm text-muted-foreground">{c.address}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
