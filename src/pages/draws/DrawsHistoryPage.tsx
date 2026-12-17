import { warsawMidnight } from "@/features/domains/draws/calendar";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  useCreateDrawAiExplanation,
  useDrawAiConsent,
  useDrawGames,
  useDrawResults,
} from "@/features/domains/draws/hooks";
import type { DrawGame, DrawResult } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useHasPermission } from "@/hooks/useHasPermission";

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("pl-PL", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function formatCurrency(amount: number | null, currency: string): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency }).format(amount);
}

function ResultCard({
  result,
  gameName,
  canExplain,
  isExplaining,
  onExplain,
}: {
  result: DrawResult;
  gameName?: string;
  canExplain: boolean;
  isExplaining: boolean;
  onExplain: (result: DrawResult) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg border">
      <button
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="w-full p-3 text-left flex items-center justify-between hover:bg-muted/30 transition-colors"
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{formatDate(result.draw_date)}</span>
            <span className="text-xs text-muted-foreground">#{result.draw_system_id}</span>
            {gameName && <span className="text-xs px-1.5 py-0.5 rounded bg-muted">{gameName}</span>}
          </div>
          <div className="font-mono text-sm mt-1">
            {result.main_numbers?.join(", ")}
            {result.special_numbers?.length ? (
              <span className="text-amber-600 dark:text-amber-400"> | {result.special_numbers.join(", ")}</span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {result.draw_result_tiers && result.draw_result_tiers.length > 0 && (
            <span className="text-xs text-muted-foreground">{result.draw_result_tiers.length} st.</span>
          )}
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </button>
      {result.draw_result_reviews && (
        <p className="p-3 text-sm text-amber-800 dark:text-amber-200">
          {result.draw_result_reviews.reason === "tiers"
            ? "Progi wygranych oczekują na weryfikację."
            : "Wynik wymaga weryfikacji. Pomijamy go przy sprawdzaniu zestawów."}
        </p>
      )}
      {expanded && !result.draw_result_reviews && result.draw_result_tiers && (
        <div className="border-t p-3 space-y-1.5">
          {result.draw_result_tiers.map((tier) => (
            <div key={tier.id} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{tier.tier_label}</span>
              <div className="flex items-center gap-4">
                {tier.winners_count != null && (
                  <span className="text-xs">{tier.winners_count.toLocaleString("pl-PL")} wygr.</span>
                )}
                <span className="font-mono font-medium">{formatCurrency(tier.prize_amount, tier.currency)}</span>
              </div>
            </div>
          ))}
          <div className="pt-2 flex justify-end">
            {canExplain ? (
              <button
                type="button"
                onClick={() => onExplain(result)}
                disabled={isExplaining}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {isExplaining ? "Generowanie..." : "Wyjaśnij AI"}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DrawsHistoryPage() {
  const { data: games } = useDrawGames();
  const navigate = useNavigate();
  const { consent, setConsent } = useDrawAiConsent();
  const { allowed: canUseAi, loading: aiPermissionLoading } = useHasPermission("ai.runtime.invoke");
  const createExplanation = useCreateDrawAiExplanation();
  const [gameId, setGameId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const limit = 20;
  const { data: results, isLoading } = useDrawResults(
    gameId,
    limit,
    page * limit,
    dateFrom ? warsawMidnight(new Date(dateFrom)) : null,
    dateTo ? warsawMidnight(new Date(Date.parse(dateTo) + 86400000)) : null,
    true,
  );

  const selectedGame = games?.find((g: DrawGame) => g.id === gameId);

  const handleExplain = async (result: DrawResult) => {
    try {
      await createExplanation.mutateAsync({ kind: "result", source_id: result.id, consent_given: consent });
      toast.success("Dodano wyjaśnienie AI");
      navigate(`/draws/ai?game_id=${result.game_id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się wygenerować wyjaśnienia AI");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Historia losowań" description="Przeglądaj archiwalne wyniki losowań." />

      {aiPermissionLoading ? null : canUseAi ? (
        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-medium">AI dla historii</h3>
          </div>
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
            <span className="leading-6 text-muted-foreground">
              Zgadzam się na wysłanie wybranego wyniku do providera AI w celu uzyskania wyjaśnienia.
            </span>
          </label>
        </div>
      ) : null}

      <div className="flex gap-2 flex-wrap">
        <button
          aria-pressed={!gameId}
          onClick={() => {
            setGameId(null);
            setPage(0);
          }}
          className={`px-3 py-1 rounded text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie
        </button>
        {games?.map((g: DrawGame) => (
          <button
            key={g.id}
            aria-pressed={gameId === g.id}
            onClick={() => {
              setGameId(g.id);
              setPage(0);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(0);
          }}
          className="px-2 py-1 rounded border text-xs bg-background"
          title="Data od"
        />
        <span className="text-xs text-muted-foreground">–</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(0);
          }}
          className="px-2 py-1 rounded border text-xs bg-background"
          title="Data do"
        />
        {(dateFrom || dateTo) && (
          <button
            onClick={() => {
              setDateFrom("");
              setDateTo("");
              setPage(0);
            }}
            className="px-2 py-1 rounded text-xs text-muted-foreground hover:text-foreground"
          >
            Wyczyść
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-lg border p-3 space-y-2">
              <div className="flex gap-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-4 w-48" />
            </div>
          ))}
        </div>
      ) : !results?.data?.length ? (
        <EmptyState
          title="Brak wyników"
          description="Nie znaleziono wyników dla wybranych kryteriów."
          icon={<Calendar className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-2">
          {results.data.map((r: DrawResult) => (
            <ResultCard
              key={r.id}
              result={r}
              gameName={selectedGame?.name}
              canExplain={canUseAi && consent}
              isExplaining={createExplanation.isPending}
              onExplain={handleExplain}
            />
          ))}
          <div className="flex gap-2 justify-center pt-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded border text-sm disabled:opacity-50"
            >
              Poprzednia
            </button>
            <button
              disabled={!results?.data || results.data.length < limit}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded border text-sm disabled:opacity-50"
            >
              Następna
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
