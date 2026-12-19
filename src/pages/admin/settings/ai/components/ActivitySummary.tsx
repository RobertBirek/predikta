import { scopes } from "@/features/ai-providers/routing";
import type { getUsageSummary } from "@/lib/aiProvidersApi";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { formatPln, formatTokens } from "./format";

const labels: Record<string, string> = {
  ...scopes,
  section: "Treści strony",
  translation: "Tłumaczenia",
  seo: "Analiza SEO",
  other: "Pozostałe i historyczne",
};
const statuses: Record<string, string> = {
  ok: "Sukces",
  pending: "W toku",
  expired: "Brak rozliczenia",
  blocked: "Odmowa",
  provider_unavailable: "Błąd modelu",
  provider_disabled: "Dostawca wyłączony",
  secret_missing: "Brak klucza",
  quota_exceeded: "Limit kosztów",
  pricing_missing: "Brak wyceny",
};
export function ActivitySummary({ usage }: { usage: Awaited<ReturnType<typeof getUsageSummary>> }) {
  const totals = new Map<string, { count: number; cost: number; cached: number }>();
  for (const e of usage.events) {
    const key = String(e.feature ?? "other");
    const row = totals.get(key) ?? { count: 0, cost: 0, cached: 0 };
    row.count += Number(e.requests);
    row.cost += Number(e.cost_pln);
    row.cached += Number(e.cached_input_tokens ?? 0);
    totals.set(key, row);
  }
  return (
    <>
      {totals.size > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Koszt według funkcji</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {[...totals]
              .sort((a, b) => b[1].cost - a[1].cost)
              .map(([key, row]) => (
                <div key={key} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <div>
                    {labels[key] ?? key}
                    <p className="text-xs text-muted-foreground">
                      Zapytania {formatTokens(row.count)} · Tokeny z pamięci {formatTokens(row.cached)}
                    </p>
                  </div>
                  <strong className="tabular-nums">{formatPln(row.cost)}</strong>
                </div>
              ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Przełączenia i problemy</CardTitle>
        </CardHeader>
        <CardContent className="divide-y text-sm">
          {!usage.history?.length && <p className="text-muted-foreground">Brak zdarzeń w wybranym okresie.</p>}
          {usage.history?.map((e, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-2 py-2">
              <div className="break-all">
                {labels[e.feature] ?? e.feature} · {e.model_id}
                <p className="text-xs text-muted-foreground">
                  {new Date(e.started_at).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" })} · Warszawa
                </p>
              </div>
              <span>
                {e.fallback_reason && <>Model zapasowy ({statuses[e.fallback_reason] ?? e.fallback_reason}) · </>}
                {statuses[e.outcome] ?? e.outcome}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
