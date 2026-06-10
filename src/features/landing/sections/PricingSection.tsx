type PricingContent = {
  headline?: string;
  description?: string;
  highlightPlan?: string;
};

const PLACEHOLDER_PLANS = [
  { id: 'free', name: 'Darmowy', price: '0 zł', features: ['1 projekt', 'Podstawowe funkcje', 'Wsparcie email'] },
  { id: 'pro', name: 'Pro', price: '49 zł', features: ['10 projektów', 'Wszystkie funkcje', 'Priorytetowe wsparcie', 'API'], popular: true },
  { id: 'enterprise', name: 'Enterprise', price: 'Kontakt', features: ['Nieograniczone projekty', 'Dedykowany opiekun', 'SLA 99.9%', 'On-premise'] },
];

export default function PricingSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as PricingContent;

  return (
    <section className={`py-24 ${className ?? ''}`}>
      <div className="container mx-auto px-4">
        {c.headline && (
          <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-muted-foreground">{c.description}</p>
        )}
        <div className="mt-16 grid gap-6 md:grid-cols-3 max-w-5xl mx-auto">
          {PLACEHOLDER_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md ${
                plan.popular ? 'ring-2 ring-primary relative' : ''
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                  Najpopularniejszy
                </span>
              )}
              <h3 className="text-xl font-semibold">{plan.name}</h3>
              <p className="mt-4 text-3xl font-bold">{plan.price}</p>
              <ul className="mt-6 space-y-3">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <svg className="h-4 w-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
