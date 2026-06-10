import type { ReactNode } from 'react';

type HeroContent = {
  headline?: string;
  subheadline?: string;
  ctaText?: string;
  ctaLink?: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  backgroundImage?: string;
  overlayColor?: string;
};

export default function HeroSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as HeroContent;

  return (
    <section className={`relative overflow-hidden py-24 md:py-32 ${className ?? ''}`}>
      {c.backgroundImage && (
        <div className="absolute inset-0">
          <img src={c.backgroundImage} alt="" className="h-full w-full object-cover" />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: c.overlayColor || 'rgba(0,0,0,0.5)' }}
          />
        </div>
      )}
      <div className="container relative z-10 mx-auto px-4 text-center">
        {c.headline && (
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            {c.headline}
          </h1>
        )}
        {c.subheadline && (
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            {c.subheadline}
          </p>
        )}
        {(c.ctaText || c.secondaryCtaText) && (
          <div className="mt-10 flex items-center justify-center gap-4">
            {c.ctaText && c.ctaLink && (
              <a href={c.ctaLink} className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-8 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90">
                {c.ctaText}
              </a>
            )}
            {c.secondaryCtaText && c.secondaryCtaLink && (
              <a href={c.secondaryCtaLink} className="inline-flex h-12 items-center justify-center rounded-md border border-input bg-background px-8 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground">
                {c.secondaryCtaText}
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
