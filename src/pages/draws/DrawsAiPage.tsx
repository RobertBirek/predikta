import { DrawReport } from "@/components/draws/DrawReport";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bot, Calendar, Dices, MessageSquare, Sparkles } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useDrawAiConsent, useDrawAiExplanations, useDrawGames } from "@/features/domains/draws/hooks";
import type { DrawAiExplanationWithRelations, DrawGame } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { useHasPermission } from "@/hooks/useHasPermission";

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatNumbers(values?: number[] | null): string {
  return values?.length ? values.join(", ") : "—";
}

function AiExplanationCard({ explanation }: { explanation: DrawAiExplanationWithRelations }) {
  const sourceTitle = explanation.draw_result_id
    ? `Wynik #${explanation.draw_results?.draw_system_id ?? "—"}`
    : explanation.generated_set_id
      ? `Kupon ${explanation.generated_sets?.generation_mode ?? "zapisany"}`
      : "Analiza";

  const sourceNumbers = explanation.draw_result_id
    ? explanation.draw_results?.main_numbers
    : explanation.generated_sets?.main_numbers;

  const sourceSpecial = explanation.draw_result_id
    ? explanation.draw_results?.special_numbers
    : explanation.generated_sets?.special_numbers;

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            {explanation.draw_games?.name ?? "Gra"}
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {sourceTitle} · {formatDateTime(explanation.created_at)}
          </div>
        </div>

        <div className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">
          {explanation.consent_given ? "zgoda potwierdzona" : "brak zgody"}
        </div>
      </div>

      <div className="rounded-lg bg-muted/40 p-3 text-sm space-y-1">
        <div className="font-mono">{formatNumbers(sourceNumbers)}</div>
        {sourceSpecial?.length ? (
          <div className="font-mono text-amber-700 dark:text-amber-300">{formatNumbers(sourceSpecial)}</div>
        ) : null}
      </div>

      {(explanation.draw_results?.draw_result_reviews ||
        (explanation.draw_results?.updated_at &&
          Date.parse(explanation.draw_results.updated_at) > Date.parse(explanation.created_at))) && (
        <p className="text-sm text-amber-800 dark:text-amber-200">
          Wynik zmienił się lub czeka na weryfikację. Wyjaśnienie może być nieaktualne.
        </p>
      )}
      <p className="whitespace-pre-wrap text-sm leading-6 text-foreground/90">
        {explanation.explanation ?? "Brak treści wyjaśnienia."}
      </p>
    </div>
  );
}

export default function DrawsAiPage() {
  const { consent, setConsent } = useDrawAiConsent();
  const { allowed: canUseAi, loading: aiPermissionLoading } = useHasPermission("ai.runtime.invoke");
  const { data: games } = useDrawGames();
  const [searchParams] = useSearchParams();
  const [gameId, setGameId] = useState<string | null>(searchParams.get("game_id"));
  const { data: explanations, isLoading } = useDrawAiExplanations(gameId, 20);

  useEffect(() => {
    const nextGameId = searchParams.get("game_id");
    if (nextGameId) {
      setGameId(nextGameId);
    }
  }, [searchParams]);

  const selectedGame = useMemo(() => games?.find((game: DrawGame) => game.id === gameId) ?? null, [games, gameId]);

  if (isLoading) {
    return <LoadingState title="Ładowanie panelu AI" />;
  }

  if (aiPermissionLoading) {
    return <LoadingState title="Sprawdzanie dostępu do AI" />;
  }

  if (!canUseAi) {
    return (
      <EmptyState
        title="Brak dostępu do AI"
        description="Twoja rola nie ma uprawnienia do uruchamiania AI dla modułu losowań."
        icon={<Sparkles className="h-8 w-8" />}
      />
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI dla losowań"
        description="Wybierz grę, aby sprawdzić własne kupony, porównać strategie i zapytać o historyczne wyniki."
      />

      <div className="grid gap-3 md:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-medium">Zgoda AI</h3>
          </div>
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
            <span className="leading-6 text-muted-foreground">
              Wyrażam zgodę na wysyłkę kontekstu wybranego wyniku lub zapisanego zestawu do providera AI w celu
              wygenerowania wyjaśnienia edukacyjnego. W razie błędu dane mogą trafić także do zapasowego dostawcy AI.
            </span>
          </label>
        </div>

        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-medium">Szybki dostęp</h3>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link to="/draws/history" className="rounded-lg border p-3 text-sm hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-2 font-medium">
                <Calendar className="h-4 w-4" />
                Historia
              </div>
              <div className="text-muted-foreground mt-1">Przejdź do wyników losowań.</div>
            </Link>
            <Link to="/draws/generator" className="rounded-lg border p-3 text-sm hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-2 font-medium">
                <Dices className="h-4 w-4" />
                Generator
              </div>
              <div className="text-muted-foreground mt-1">Wygeneruj nowy zestaw.</div>
            </Link>
          </div>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button
          type="button"
          aria-pressed={!gameId}
          onClick={() => setGameId(null)}
          className={`rounded-md px-3 py-1.5 text-sm ${!gameId ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie gry
        </button>
        {games?.map((game: DrawGame) => (
          <button
            key={game.id}
            type="button"
            aria-pressed={gameId === game.id}
            onClick={() => setGameId(game.id)}
            className={`rounded-md px-3 py-1.5 text-sm ${gameId === game.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {game.name}
          </button>
        ))}
      </div>

      {selectedGame && <DrawReport key={selectedGame.id} gameId={selectedGame.id} game={selectedGame} ai />}
      <p className="text-xs text-muted-foreground">
        Predikta to narzędzie analityczne i edukacyjne. Generator liczb (w tym generator AI) służy wyłącznie celom
        rozrywkowym. Wyniki gier liczbowych są losowe — żadne narzędzie statystyczne ani AI nie jest w stanie ich
        przewidzieć z gwarantowaną skutecznością. Predikta nie gwarantuje żadnych wygranych. Korzystaj odpowiedzialnie.
        Tylko dla osób pełnoletnich (18+).
      </p>
      {selectedGame ? (
        <div className="rounded-lg border bg-muted/20 p-3 text-sm text-muted-foreground">
          Pokazywane są wyjaśnienia dla gry <span className="font-medium text-foreground">{selectedGame.name}</span>.
        </div>
      ) : null}

      {!explanations?.length ? (
        <EmptyState
          title="Brak wyjaśnień AI"
          description="Włącz zgodę i wygeneruj wyjaśnienie z ekranu wyniku lub generatora, aby zobaczyć historię tutaj."
          icon={<Sparkles className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3">
          {explanations.map((explanation) => (
            <AiExplanationCard key={explanation.id} explanation={explanation} />
          ))}
        </div>
      )}
    </div>
  );
}
