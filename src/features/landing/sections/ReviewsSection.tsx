type ReviewItem = {
  author?: string;
  rating?: number;
  title?: string;
  content?: string;
};

type ReviewsContent = {
  headline?: string;
  description?: string;
  items?: ReviewItem[];
};

function StarRating({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <svg key={star} className={`${cls} ${star <= rating ? 'text-amber-400' : 'text-muted-foreground/30'}`} fill="currentColor" viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </div>
  );
}

export default function ReviewsSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as ReviewsContent;
  const items = c.items ?? [];

  return (
    <section className={`py-24 ${className ?? ''}`}>
      <div className="container mx-auto px-4">
        {c.headline && <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl">{c.headline}</h2>}
        {c.description && <p className="mx-auto mt-4 max-w-xl text-center text-lg text-muted-foreground">{c.description}</p>}
        {items.length > 0 && (
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3 max-w-5xl mx-auto">
            {items.map((item, i) => (
              <div key={i} className="rounded-xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
                <StarRating rating={item.rating ?? 5} size="md" />
                {item.title && <h3 className="mt-3 font-semibold">{item.title}</h3>}
                {item.content && <p className="mt-2 text-sm text-muted-foreground line-clamp-4">{item.content}</p>}
                {item.author && <p className="mt-4 text-xs text-muted-foreground font-medium">— {item.author}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export { StarRating };
