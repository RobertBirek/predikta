import { TicketScanner } from "@/components/draws/TicketScanner";
import { NameFavorite } from "@/components/draws/TicketTools";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { TicketComparison } from "@/components/draws/TicketComparison";
import { TicketChecks } from "@/components/draws/TicketChecks";
import { Button } from "@/components/ui/button";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { BookOpen, Dices, Sparkles, Trash2 } from "lucide-react";
import {
  useCreateDrawAiExplanation,
  useDeleteGeneratedSet,
  useGeneratedSets,
  useTicketDraws,
} from "@/features/domains/draws/hooks";
import type { GeneratedSet } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { useHasPermission } from "@/hooks/useHasPermission";

type GeneratedSetWithGame = GeneratedSet & { draw_games?: { name: string } };

const PAGE_SIZE = 10;

function toJournalUrl(set: GeneratedSetWithGame) {
  const params = new URLSearchParams();
  params.set("game_id", set.game_id);
  params.set("numbers", set.main_numbers.join(","));
  if (set.special_numbers.length) {
    params.set("special", set.special_numbers.join(","));
  }
  params.set("ticket", set.id);
  return `/draws/plays?${params.toString()}`;
}

const generationModes = new Map([
  ["manual", "ręczny"],
  ["random", "losowy"],
  ["hot", "najczęstsze liczby"],
  ["cold", "najrzadsze liczby"],
  ["balanced", "zrównoważony"],
  ["pro", "Pro"],
  ["anti-popular", "Anti-popular"],
  ["wheel", "seria"],
]);

export default function DrawsTicketsPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const sets = useGeneratedSets(PAGE_SIZE + 1, page * PAGE_SIZE);
  const tickets = sets.data?.slice(0, PAGE_SIZE) ?? [];
  const checks = useTicketDraws(tickets.map((ticket) => ticket.game_id));
  const hasNext = (sets.data?.length ?? 0) > PAGE_SIZE;
  const [consent, setConsent] = useState<string | null>(null);
  const { allowed: canUseAi, loading: aiPermissionLoading } = useHasPermission("ai.runtime.invoke");
  const createExplanation = useCreateDrawAiExplanation();
  const deleteGeneratedSet = useDeleteGeneratedSet();
  const [deleteTarget, setDeleteTarget] = useState<GeneratedSetWithGame | null>(null);

  const available = canUseAi && !aiPermissionLoading && !sets.isFetching && !sets.isError && !deleteTarget;
  const consentKey = (ticket: GeneratedSet) => JSON.stringify([page, sets.dataUpdatedAt, ticket]);
  const valid = available && tickets.some((ticket) => consentKey(ticket) === consent);
  useEffect(() => {
    if (!valid) setConsent(null);
  }, [valid]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGeneratedSet.mutateAsync(deleteTarget.id);
      if (page && tickets.length === 1 && !hasNext) setPage(page - 1);
      toast.success("Usunięto kupon");
      setDeleteTarget(null);
    } catch {
      toast.error("Nie udało się usunąć kuponu.");
    }
  };

  const handleExplain = async (ticketId: string) => {
    const selected = tickets.find((ticket) => ticket.id === ticketId);
    if (!available || !selected || consent !== consentKey(selected) || createExplanation.isPending) return;
    setConsent(null);
    try {
      await createExplanation.mutateAsync({ kind: "generated_set", source_id: ticketId, consent_given: true });
      toast.success("Dodano wyjaśnienie AI");
      navigate(`/draws/ai?game_id=${tickets?.find((ticket) => ticket.id === ticketId)?.game_id ?? ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się wygenerować wyjaśnienia AI");
    }
  };

  if (sets.isLoading) return <LoadingState title="Ładowanie kuponów" />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Moje kupony"
        description="Co minutę sprawdzamy losowania od zapisu kuponu. Kwoty z tabel dotyczą jednego zestawu przy podstawowej stawce. Nie potwierdzają udziału ani wypłaty i nie zmieniają bilansu."
      />
      <TicketScanner />
      {!sets.isError && tickets.length > 0 && <TicketComparison owner={tickets[0].user_id} />}
      {!sets.isError && checks.isError && (
        <p role="alert">
          Nie udało się sprawdzić wyników.{" "}
          <button className="underline" onClick={() => void checks.refetch()}>
            Spróbuj ponownie
          </button>
        </p>
      )}

      {sets.isError ? (
        <p role="alert">
          Nie udało się pobrać kuponów.{" "}
          <button className="underline" onClick={() => void sets.refetch()}>
            Spróbuj ponownie
          </button>
        </p>
      ) : !tickets.length ? (
        <EmptyState
          title="Brak zapisanych kuponów"
          description="Wygeneruj zestaw, a potem zapisz go jako kupon, żeby pojawił się tutaj."
          icon={<Dices className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3">
          {tickets.map((ticket: GeneratedSetWithGame) => {
            const game = checks.data?.find((g) => g.id === ticket.game_id);
            return (
              <article key={ticket.id} className="rounded-xl border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-semibold">{game?.name ?? ticket.draw_games?.name ?? "Kupon"}</h2>
                      <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">
                        {generationModes.get(ticket.generation_mode) ?? ticket.generation_mode}
                      </span>
                      {ticket.ai_used ? (
                        <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">AI</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Kupon #{ticket.id.slice(0, 8)} · Zapisano{" "}
                      <time dateTime={ticket.created_at}>{formatDrawDateTime(new Date(ticket.created_at))}</time>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ticket)}
                    className="grid size-10 shrink-0 place-items-center text-muted-foreground hover:text-red-500"
                    aria-label={`Usuń kupon ${ticket.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <TicketChecks ticket={ticket} game={game} loading={checks.isLoading} failed={checks.isError} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/draws/generator?game_id=${ticket.game_id}&numbers=${ticket.main_numbers.join(",")}${ticket.special_numbers.length ? `&special=${ticket.special_numbers.join(",")}` : ""}`,
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    Użyj w generatorze
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(toJournalUrl(ticket))}
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Zapisz w dzienniku
                  </button>
                  <NameFavorite ticket={ticket} />
                  {canUseAi && !aiPermissionLoading ? (
                    <>
                      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                        <Checkbox
                          checked={valid && consent === consentKey(ticket)}
                          disabled={!available || createExplanation.isPending}
                          onCheckedChange={(checked) => setConsent(checked === true ? consentKey(ticket) : null)}
                        />
                        Zgadzam się na jednorazowe wysłanie tego kuponu do dostawcy AI w celu przygotowania wyjaśnienia.
                      </label>
                      <button
                        type="button"
                        onClick={() => handleExplain(ticket.id)}
                        disabled={!valid || consent !== consentKey(ticket) || createExplanation.isPending}
                        className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {createExplanation.isPending ? "Generowanie..." : "Wyjaśnij AI"}
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {(page > 0 || hasNext) && (
        <nav aria-label="Strony kuponów" className="flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
            Nowsze kupony
          </Button>
          <span className="text-sm">Strona {page + 1}</span>
          <Button size="sm" variant="outline" disabled={!hasNext} onClick={() => setPage(page + 1)}>
            Starsze kupony
          </Button>
        </nav>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Usunąć kupon?"
        description="Usunięcie jest trwałe i kupon zniknie z listy zapisanych zestawów."
        confirmLabel="Usuń"
        confirmVariant="destructive"
        loading={deleteGeneratedSet.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
