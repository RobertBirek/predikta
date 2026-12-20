import { useInfiniteQuery } from "@tanstack/react-query";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import { Button } from "@/components/ui/button";
import { fetchPageAnalytics } from "@/features/section-analytics/api";
import { Eye, MousePointerClick, Users } from "lucide-react";

export default function PageStatisticsPage() {
  const report = useInfiniteQuery({
    queryKey: ["analytics", "pages"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchPageAnalytics(pageParam),
    getNextPageParam: (page) => page.next,
    retry: false,
  });
  const totals = report.data?.pages[0]?.totals;
  const stats = report.data?.pages.flatMap((page) => page.rows) ?? [];

  return (
    <div>
      <PageHeader title="Statystyki strony" description="Podgląd wyświetleń i kliknięć na stronach." />
      {report.isError && !report.isFetchNextPageError ? (
        <ReadError what="statystyk strony" retry={report.refetch} />
      ) : !totals ? (
        <LoadingState title="Ładowanie statystyk..." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4 flex items-center gap-3">
              <Eye className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totals.views}</p>
                <p className="text-xs text-muted-foreground">Wyświetlenia</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <MousePointerClick className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totals.clicks}</p>
                <p className="text-xs text-muted-foreground">Kliknięcia</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <Users className="h-8 w-8 text-primary" />
              <div>
                <p className="text-2xl font-bold">{totals.sessions}</p>
                <p className="text-xs text-muted-foreground">Sesje</p>
              </div>
            </Card>
          </div>
          <div className="grid gap-3">
            {stats.map((s) => (
              <Card key={s.page} className="p-4 flex flex-wrap gap-2 items-center justify-between">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{s.page === "home" || s.page === "/" ? "Strona główna" : s.page}</p>
                  <p className="text-xs text-muted-foreground">{s.sessions} sesji</p>
                </div>
                <div className="flex gap-4 text-sm">
                  <span>{s.views} wyświetleń</span>
                  <span>{s.clicks} kliknięć</span>
                </div>
              </Card>
            ))}
            {report.isFetchNextPageError ? (
              <ReadError what="kolejnych stron" retry={report.fetchNextPage} />
            ) : (
              report.hasNextPage && (
                <Button variant="outline" disabled={report.isFetching} onClick={() => void report.fetchNextPage()}>
                  Pokaż więcej
                </Button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
