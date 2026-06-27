import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Dices, Trash2 } from "lucide-react";
import { useDeleteFavorite, useUserFavorites } from "@/features/domains/draws/hooks";
import type { UserDrawFavorite } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";

type FavoriteWithGame = UserDrawFavorite & { draw_games?: { name: string } };

function formatFavoriteNumbers(favorite: FavoriteWithGame) {
  const main = favorite.main_numbers?.join(", ") ?? "";
  const special = favorite.special_numbers?.length ? ` | ${favorite.special_numbers.join(", ")}` : "";
  return `${main}${special}`;
}

function toGeneratorUrl(favorite: FavoriteWithGame) {
  const params = new URLSearchParams();
  params.set("game_id", favorite.game_id);
  params.set("numbers", favorite.main_numbers.join(","));
  if (favorite.special_numbers.length) {
    params.set("special", favorite.special_numbers.join(","));
  }
  return `/draws/generator?${params.toString()}`;
}

export default function DrawsFavoritesPage() {
  const navigate = useNavigate();
  const { data: favorites, isLoading } = useUserFavorites();
  const deleteFavorite = useDeleteFavorite();
  const [deleteTarget, setDeleteTarget] = useState<FavoriteWithGame | null>(null);

  const orderedFavorites = useMemo(() => favorites ?? [], [favorites]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteFavorite.mutateAsync(deleteTarget.id);
    toast.success("Usunięto z ulubionych");
    setDeleteTarget(null);
  };

  if (isLoading) return <LoadingState title="Ładowanie ulubionych liczb" />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Moje liczby"
        description="Lista zapisanych zestawów. Możesz je otworzyć w generatorze albo usunąć z listy."
      />

      {!orderedFavorites.length ? (
        <EmptyState
          title="Brak zapisanych zestawów"
          description="Dodaj pierwszy zestaw z generatora, aby pojawił się tutaj."
          icon={<Dices className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3">
          {orderedFavorites.map((favorite) => (
            <div key={favorite.id} className="rounded-xl border bg-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{favorite.label || "Zapisany zestaw"}</span>
                    {favorite.draw_games?.name ? (
                      <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">
                        {favorite.draw_games.name}
                      </span>
                    ) : null}
                  </div>
                  <div className="font-mono text-sm text-muted-foreground">{formatFavoriteNumbers(favorite)}</div>
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(favorite)}
                  className="text-muted-foreground hover:text-red-500"
                  aria-label={`Usuń zestaw ${favorite.id}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate(toGeneratorUrl(favorite))}
                  className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
                >
                  <Dices className="h-3.5 w-3.5" />
                  Użyj w generatorze
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Usunąć zapisany zestaw?"
        description="Usunięcie jest trwałe i zestaw zniknie z listy ulubionych."
        confirmLabel="Usuń"
        confirmVariant="destructive"
        loading={deleteFavorite.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
