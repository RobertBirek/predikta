import { useState } from 'react';

type FAQItem = { question?: string; answer?: string };

type FAQContent = {
  headline?: string;
  items?: FAQItem[];
};

function AccordionItem({ question, answer, defaultOpen }: { question?: string; answer?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen ?? false);

  return (
    <div className="border-b">
      <button
        type="button"
        className="flex w-full items-center justify-between py-4 text-left text-sm font-medium hover:text-foreground/80 transition-colors"
        onClick={() => setOpen(!open)}
      >
        <span>{question}</span>
        <svg
          className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && answer && (
        <div className="pb-4 text-sm text-muted-foreground">{answer}</div>
      )}
    </div>
  );
}

export default function FAQSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
  const c = content as unknown as FAQContent;
  const items = c.items ?? [];

  return (
    <section className={`py-24 ${className ?? ''}`}>
      <div className="container mx-auto max-w-3xl px-4">
        {c.headline && (
          <h2 className="text-3xl font-bold text-center tracking-tight sm:text-4xl mb-12">{c.headline}</h2>
        )}
        <div className="rounded-xl border bg-card p-6">
          {items.map((item, i) => (
            <AccordionItem key={i} question={item.question} answer={item.answer} defaultOpen={i === 0} />
          ))}
        </div>
      </div>
    </section>
  );
}
