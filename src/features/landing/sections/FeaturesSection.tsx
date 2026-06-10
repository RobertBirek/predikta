type FeaturesContent = {
  headline?: string;
  description?: string;
  columns?: string;
  items?: { icon?: string; title?: string; description?: string }[];
};

export default function FeaturesSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as FeaturesContent;
  const cols = c.columns ? parseInt(c.columns) : 3;
  const items = c.items ?? [];

  return (
    <section className={`py-24 ${className ?? ''}`}>
      <div className="container mx-auto px-4">
        {c.headline && (
          <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-muted-foreground">{c.description}</p>
        )}
        <div
          className="mt-16 grid gap-8"
          style={{ gridTemplateColumns: `repeat(${Math.min(cols, 4)}, minmax(0, 1fr))` }}
        >
          {items.map((item, i) => (
            <div key={i} className="rounded-xl border bg-card p-6 text-center shadow-sm transition-shadow hover:shadow-md">
              {item.icon && <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary text-2xl">{item.icon}</div>}
              {item.title && <h3 className="text-lg font-semibold">{item.title}</h3>}
              {item.description && <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
