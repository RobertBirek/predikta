import type { DrawStatsSnapshot } from "@/features/domains/draws/types";

const gameChoiceClass =
  "min-h-10 rounded-lg border bg-card px-3 text-sm font-medium hover:border-primary focus-visible:outline focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

export function GameChoice({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={gameChoiceClass} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

const date = new Intl.DateTimeFormat("pl-PL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Warsaw",
});

export function DrawScope({
  name,
  stats,
  dashboard = false,
}: {
  name: string;
  stats?: Pick<DrawStatsSnapshot, "date_from" | "date_to" | "total_draws" | "draw_review_count"> | null;
  dashboard?: boolean;
}) {
  const Heading = dashboard ? "h1" : "h2";
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="border-l-4 border-primary pl-3">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Analiza historyczna</p>
        <Heading className="text-2xl font-semibold tracking-tight">{name}</Heading>
      </div>
      {!!stats?.draw_review_count && (
        <p className="text-sm text-amber-800 dark:text-amber-200">
          Statystyki obejmują wyniki oczekujące na weryfikację ({stats.draw_review_count}).
        </p>
      )}
      {stats && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm tabular-nums">
          <div>
            <dt className="text-xs text-muted-foreground">Okres losowań</dt>
            <dd className="font-semibold">
              {stats.date_from ? date.format(new Date(stats.date_from)) : "—"} –{" "}
              {stats.date_to ? date.format(new Date(stats.date_to)) : "—"}
            </dd>
          </div>
          {!dashboard && (
            <div>
              <dt className="text-xs text-muted-foreground">Liczba losowań</dt>
              <dd className="font-semibold">{stats.total_draws?.toLocaleString("pl-PL") ?? "—"}</dd>
            </div>
          )}
        </dl>
      )}
    </header>
  );
}
