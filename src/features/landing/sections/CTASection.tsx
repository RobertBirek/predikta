type CTAContent = {
  headline?: string;
  description?: string;
  buttonText?: string;
  buttonLink?: string;
  backgroundImage?: string;
};

export default function CTASection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as CTAContent;

  return (
    <section className={`relative overflow-hidden py-24 ${className ?? ''}`}>
      {c.backgroundImage && (
        <div className="absolute inset-0">
          <img src={c.backgroundImage} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/50" />
        </div>
      )}
      <div className="container relative z-10 mx-auto px-4 text-center">
        {c.headline && (
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl text-foreground">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">{c.description}</p>
        )}
        {c.buttonText && c.buttonLink && (
          <div className="mt-8">
            <a href={c.buttonLink} className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-8 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90">
              {c.buttonText}
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
