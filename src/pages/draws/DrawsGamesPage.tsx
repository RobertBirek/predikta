import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, FolderOpen } from "lucide-react";
import { useDrawGameInfos, useDrawGames, useDrawSchedules } from "@/features/domains/draws/hooks";
import type { DrawGame, DrawGameSchedule } from "@/features/domains/draws/types";
import { formatScheduleLabel, getNextDrawDate } from "@/features/domains/draws/utils";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

const DAYS_PL = ["Niedz.", "Pon.", "Wt.", "Śr.", "Czw.", "Pt.", "Sob."];

export default function DrawsGamesPage() {
  const { data: games, isLoading } = useDrawGames();
  const { data: schedules, isLoading: schedulesLoading } = useDrawSchedules();
  const { data: gameInfos } = useDrawGameInfos();

  const activeGames = useMemo(
    () => (games ?? []).slice().sort((a: DrawGame, b: DrawGame) => a.ui_order - b.ui_order),
    [games],
  );

  const schedulesByGameId = useMemo(() => {
    const map = new Map<string, DrawGameSchedule[]>();
    for (const schedule of schedules ?? []) {
      const current = map.get(schedule.game_id) ?? [];
      current.push(schedule);
      map.set(schedule.game_id, current);
    }
    return map;
  }, [schedules]);

  const infoByGameId = useMemo(() => new Map((gameInfos ?? []).map((item) => [item.game_id, item])), [gameInfos]);

  if (isLoading) return <LoadingState title="Ładowanie gier" />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Gry i harmonogramy"
        description="Przegląd dostępnych gier, terminów losowań i najważniejszych zasad."
      />

      {!activeGames.length ? (
        <EmptyState
          title="Brak gier"
          description="Nie ma jeszcze skonfigurowanych gier losowań."
          icon={<FolderOpen className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {activeGames.map((game) =>
            (() => {
              const info = infoByGameId.get(game.id);

              return (
                <Link
                  key={game.id}
                  to={`/draws/games/${game.id}`}
                  className="rounded-xl border bg-card p-4 hover:border-primary/50 transition-colors space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{game.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {game.main_numbers_count} z {game.main_numbers_max}
                        {game.special_numbers_count > 0 ? ` + ${game.special_numbers_count}` : ""}
                      </div>
                    </div>
                    <span
                      className={`text-xs px-2 py-0.5 rounded ${game.is_active ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}
                    >
                      {game.is_active ? "Aktywna" : "Nieaktywna"}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-muted-foreground">
                    <div>{info?.coupon_price_text ?? "Cena w przygotowaniu"}</div>
                    <div>{info?.draws_label ?? "Brak opisu harmonogramu"}</div>
                  </div>

                  {(() => {
                    const gameSchedules = schedulesByGameId.get(game.id) ?? [];
                    const next = getNextDrawDate(gameSchedules, game.timezone);
                    if (schedulesLoading)
                      return <span className="text-xs text-muted-foreground">Ładowanie harmonogramu...</span>;
                    if (!gameSchedules.length)
                      return <span className="text-xs text-muted-foreground">Brak harmonogramu</span>;

                    return (
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div>
                          Następne: <span className="font-medium text-foreground">{next ? `${next.time}` : "—"}</span>
                        </div>
                        <div>
                          {gameSchedules.map((s) => `${DAYS_PL[s.day_of_week]} ${formatScheduleLabel(s)}`).join(", ")}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    Szczegóły gry
                    <Clock className="h-4 w-4 ml-auto" />
                  </div>
                </Link>
              );
            })(),
          )}
        </div>
      )}
    </div>
  );
}
