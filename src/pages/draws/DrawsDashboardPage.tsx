import { useDrawGames, useGeneratedSets } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Calendar, BarChart3, Dices, BookOpen } from "lucide-react";
import { Link } from "react-router-dom";

export default function DrawsDashboardPage() {
  const { data: games, isLoading } = useDrawGames();
  const { data: recentSets } = useGeneratedSets(5);

  if (isLoading) return <LoadingState title="Analiza losowań" />;

  const quickLinks = [
    { to: "/business/draws/history", icon: Calendar, title: "Historia losowań", desc: "Przeglądaj archiwalne wyniki" },
    {
      to: "/business/draws/statistics",
      icon: BarChart3,
      title: "Statystyki",
      desc: "Częstotliwości, trendy, hot/cold",
    },
    { to: "/business/draws/generator", icon: Dices, title: "Generator", desc: "Generuj zestawy analityczne" },
    { to: "/business/draws/journal", icon: BookOpen, title: "Dziennik", desc: "Twój prywatny dziennik" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analiza losowań"
        description="Neutralny moduł analizy historycznych losowań, statystyk i generatora."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {quickLinks.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="rounded-xl border bg-card p-4 hover:border-primary/50 transition-colors"
          >
            <link.icon className="h-5 w-5 text-muted-foreground mb-2" />
            <div className="font-medium">{link.title}</div>
            <div className="text-sm text-muted-foreground">{link.desc}</div>
          </Link>
        ))}
      </div>

      <div className="rounded-xl border">
        <div className="p-4 border-b">
          <h3 className="font-medium">Dostępne gry</h3>
        </div>
        <div className="p-4">
          {!games?.length ? (
            <EmptyState title="Brak gier" description="Skontaktuj się z administratorem." />
          ) : (
            <div className="grid gap-2">
              {games.map((game: any) => (
                <div key={game.id} className="flex items-center justify-between rounded-lg border p-3">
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
              ))}
            </div>
          )}
        </div>
      </div>

      {recentSets?.length > 0 && (
        <div className="rounded-xl border">
          <div className="p-4 border-b">
            <h3 className="font-medium">Ostatnie zestawy</h3>
          </div>
          <div className="p-4 space-y-2">
            {recentSets.map((set: any) => (
              <div key={set.id} className="flex items-center justify-between rounded-lg border p-3">
                <div className="font-mono">
                  {set.main_numbers?.join(", ")}
                  {set.special_numbers?.length ? ` | ${set.special_numbers.join(", ")}` : ""}
                </div>
                <div className="text-xs text-muted-foreground capitalize">{set.generation_mode}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <p className="text-sm text-amber-800 dark:text-amber-200">
          Predikta to narzędzie analityczne i edukacyjne. Generator liczb służy wyłącznie celom rozrywkowym. Wyniki gier
          liczbowych są losowe. Predikta nie gwarantuje żadnych wygranych.
        </p>
      </div>
    </div>
  );
}
