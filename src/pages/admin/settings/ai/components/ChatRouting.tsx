import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { estimate, scopes } from "@/features/ai-providers/routing";
import { getAiProvider, type AiProviderSafe } from "@/lib/aiProvidersApi";
import type { RegisteredModel } from "@/features/ai-providers/types";

export function ScopeSelect({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  return (
    <label className="block text-sm">
      Zastosowanie modelu
      <select
        className="block w-full border rounded-md bg-background p-2 mt-1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {Object.entries(scopes).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
export function ChatRouting({ models, providers }: { models: RegisteredModel[]; providers: AiProviderSafe[] }) {
  const [scope, setScope] = useState("period_report");
  const [input, setInput] = useState(1000),
    [output, setOutput] = useState(500);
  const route = models.filter(
    (m) =>
      m.is_enabled &&
      providers.some((p) => p.id === m.provider_id && p.is_enabled) &&
      (!m.params?.predikta_scope || m.params.predikta_scope === "all" || m.params.predikta_scope === scope),
  );
  const ids = [...new Set(route.map((m) => m.provider_id))];
  const prices = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["ai-provider-prices", id],
      queryFn: async () => (await getAiProvider(id)).pricing,
      staleTime: 30000,
      retry: false,
    })),
  });
  return (
    <section className="rounded-xl border bg-card p-4 space-y-3 my-4 text-sm">
      <h2 className="font-semibold text-lg">Kolejność modeli czatu</h2>
      <p>
        Wybierz funkcję, żeby sprawdzić kolejność. Zmienisz ją strzałkami na liście modeli. Przy błędzie połączenia,
        braku klucza lub wyczerpaniu limitu kolejne modele mogą otrzymać to samo pytanie.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <ScopeSelect value={scope} onChange={setScope} />
        {(
          [
            ["Tokeny wejściowe", input, setInput],
            ["Tokeny odpowiedzi", output, setOutput],
          ] as const
        ).map(([label, n, set]) => (
          <label key={label}>
            {label}
            <input
              className="block w-full border rounded-md bg-background p-2 mt-1"
              type="number"
              min={0}
              max={10000000}
              value={n}
              onChange={(e) => set(Math.min(1e7, Math.max(0, Math.floor(Number(e.target.value)))))}
            />
          </label>
        ))}
      </div>
      {!route.length && <p>Brak włączonego modelu dla tej funkcji.</p>}
      <ol className="divide-y">
        {route.map((m, i) => {
          const q = prices[ids.indexOf(m.provider_id)];
          const cost = estimate(q.data ?? [], m.source_model_id, input, output);
          return (
            <li key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 break-words">
                <span className="text-xs text-muted-foreground">{i ? "Zapasowy " + i : "Podstawowy"}</span>
                <p className="font-semibold">
                  {providers.find((p) => p.id === m.provider_id)?.name} · {m.source_model_id}
                </p>
              </div>
              <span className="font-mono">
                {q.isLoading
                  ? "Pobieranie…"
                  : q.isError
                    ? "Błąd odczytu"
                    : cost
                      ? cost.amount.toLocaleString("pl-PL", { maximumFractionDigits: 8 }) + " " + cost.currency
                      : "Brak pełnego cennika"}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        Szacunek za jedno zapytanie według zapisanych stawek za tokeny. Nie obejmuje opłat dodatkowych. Przed włączeniem
        dostawcy sprawdź jego cennik i zasady przetwarzania danych.
      </p>
    </section>
  );
}
