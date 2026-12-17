import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { DrawResult } from "@/features/domains/draws/types";

const date = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function HistoryResult({
  result,
  gameName,
  children,
}: {
  result: DrawResult;
  gameName: string;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const review = result.draw_result_reviews;
  const time = date.format(new Date(result.draw_date));
  const label = [
    `${gameName} #${result.draw_system_id}`,
    time,
    `Liczby główne ${result.main_numbers.join(", ")}`,
    result.special_numbers?.length ? `Liczby dodatkowe ${result.special_numbers.join(", ")}` : "",
    review ? "W trakcie weryfikacji" : "",
  ]
    .filter(Boolean)
    .join(". ");
  const tiers = result.draw_result_tiers ?? [];
  const detailsId = `result-${result.id}`;
  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <button
        type="button"
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={detailsId}
        className="flex w-full items-center gap-3 p-3 text-left hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="grid min-w-0 flex-1 items-center gap-2 lg:grid-cols-[15rem_1fr]">
          <span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <strong className="font-semibold">{gameName}</strong>
              <span className="font-mono text-sm text-muted-foreground">#{result.draw_system_id}</span>
            </span>
            <time className="text-sm text-muted-foreground" dateTime={result.draw_date}>
              {time}
            </time>
          </span>
          <span className="flex flex-wrap items-center gap-1 font-mono text-sm font-medium tabular-nums">
            <span className="sr-only">Liczby główne</span>
            {result.main_numbers.map((n, i) => (
              <span key={i} className="grid size-8 place-items-center rounded-md border bg-background">
                {n}
              </span>
            ))}
            {!!result.special_numbers?.length && (
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="px-0.5">
                  +
                </span>
                <span className="sr-only">Liczby dodatkowe</span>
                {result.special_numbers.map((n, i) => (
                  <span
                    key={i}
                    className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground"
                  >
                    {n}
                  </span>
                ))}
              </span>
            )}
          </span>
        </span>
        <ChevronDown aria-hidden className={expanded ? "size-4 shrink-0 rotate-180" : "size-4 shrink-0"} />
      </button>
      {review && (
        <p className="px-3 pb-3 text-sm text-amber-800 dark:text-amber-200 sm:px-4">
          {review.reason === "tiers"
            ? "Progi wygranych oczekują na weryfikację."
            : "Wynik wymaga weryfikacji. Pomijamy go przy sprawdzaniu zestawów."}
        </p>
      )}
      <div id={detailsId} hidden={!expanded} className="space-y-3 border-t p-3 text-sm sm:p-4">
        {expanded &&
          (review ? (
            <p>Do zakończenia weryfikacji szczegóły wygranych są niedostępne.</p>
          ) : (
            <>
              {tiers.length ? (
                <dl className="space-y-2">
                  {tiers.map((tier) => (
                    <div key={tier.id} className="flex flex-wrap items-center justify-between gap-2">
                      <dt>{tier.tier_label}</dt>
                      <dd className="flex flex-wrap items-baseline gap-x-4 tabular-nums">
                        {tier.winners_count != null && (
                          <span className="text-xs text-muted-foreground">
                            {tier.winners_count.toLocaleString("pl-PL")} wygr.
                          </span>
                        )}
                        <strong>
                          {tier.prize_amount == null
                            ? "—"
                            : tier.prize_amount.toLocaleString("pl-PL", { style: "currency", currency: tier.currency })}
                        </strong>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>Brak danych o wygranych dla tego losowania.</p>
              )}
              {children}
            </>
          ))}
      </div>
    </article>
  );
}
