import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { useAddFavorite, useCheckDrawSet } from "@/features/domains/draws/hooks";
import type { GeneratedSet } from "@/features/domains/draws/types";
import { formatDrawDateTime } from "@/features/domains/draws/utils";
import { Button } from "@/components/ui/button";

export function NameFavorite({ ticket }: { ticket: GeneratedSet }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const save = useAddFavorite();
  if (!open)
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Star className="size-4 mr-2" aria-hidden />
        Dodaj do ulubionych
      </Button>
    );
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || save.isPending) return;
        save.mutate(
          {
            game_id: ticket.game_id,
            main_numbers: ticket.main_numbers,
            special_numbers: ticket.special_numbers,
            label: name.trim(),
          },
          {
            onSuccess: () => {
              setOpen(false);
              setName("");
              toast.success("Zapisano zestaw w ulubionych");
            },
            onError: () => toast.error("Nie udało się dodać zestawu do ulubionych."),
          },
        );
      }}
    >
      <input
        autoFocus
        className="rounded border bg-background px-2 text-sm min-w-0"
        aria-label="Nazwa ulubionego zestawu"
        placeholder="Nazwa zestawu"
        maxLength={60}
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button size="sm" disabled={save.isPending || !name.trim()}>
        Zapisz nazwę
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Anuluj
      </Button>
    </form>
  );
}

export function AllDraws({ id }: { id: string }) {
  const { data, isFetching, isError, refetch } = useCheckDrawSet(id, false);
  return (
    <div className="mt-1 text-xs">
      <button className="py-2 underline underline-offset-4" disabled={isFetching} onClick={() => void refetch()}>
        {isFetching ? "Sprawdzanie…" : data ? "Odśwież pełną historię" : "Sprawdź całą historię"}
      </button>
      {isError ? (
        <p role="alert">Nie udało się sprawdzić historii.</p>
      ) : (
        data &&
        (data.total && data.first && data.last ? (
          <div className="space-y-1">
            <p>
              {data.total} losowań, także sprzed zapisu. Od {formatDrawDateTime(new Date(data.first))} do{" "}
              {formatDrawDateTime(new Date(data.last))}.
            </p>
            <p>Trafienia główne + dodatkowe · liczba losowań</p>
            <dl className="flex flex-wrap gap-2">
              {Object.entries(data.counts)
                .sort(([a], [b]) => b.localeCompare(a, "pl", { numeric: true }))
                .map(([hit, n]) => (
                  <div key={hit} className="rounded bg-muted p-2 text-center tabular-nums">
                    <dt>{hit}</dt>
                    <dd className="font-semibold">{n}</dd>
                  </div>
                ))}
            </dl>
          </div>
        ) : (
          <p>Brak dostępnych wyników.</p>
        ))
      )}
    </div>
  );
}
