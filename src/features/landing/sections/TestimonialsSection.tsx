type TestimonialItem = { author?: string; role?: string; text?: string; avatar?: string };

type TestimonialsContent = {
  headline?: string;
  items?: TestimonialItem[];
};

export default function TestimonialsSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as TestimonialsContent;
  const items = c.items ?? [];

  return (
    <section className={`py-24 bg-muted/30 ${className ?? ''}`}>
      <div className="container mx-auto px-4">
        {c.headline && (
          <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl">{c.headline}</h2>
        )}
        <div className="mt-16 grid gap-6 md:grid-cols-2 lg:grid-cols-3 max-w-6xl mx-auto">
          {items.map((item, i) => (
            <div key={i} className="rounded-xl border bg-card p-6 shadow-sm">
              <svg className="mb-4 h-6 w-6 text-primary/40" fill="currentColor" viewBox="0 0 24 24"><path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10H14.017zM0 21v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151C7.563 6.068 6 8.789 6 11h4v10H0z" /></svg>
              {item.text && <p className="text-sm leading-relaxed text-muted-foreground">{item.text}</p>}
              <div className="mt-4 flex items-center gap-3">
                {item.avatar && <img src={item.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />}
                <div>
                  {item.author && <p className="text-sm font-semibold">{item.author}</p>}
                  {item.role && <p className="text-xs text-muted-foreground">{item.role}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
