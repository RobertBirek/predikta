import { useInfiniteQuery } from "@tanstack/react-query";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Card } from "@/components/ui/card";
import { fetchSectionAnalytics } from "@/features/section-analytics/api";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import { Button } from "@/components/ui/button";
import { getSectionLabel } from "@/features/landing/registry";

export default function SectionAnalyticsPage() {
  const report = useInfiniteQuery({
    queryKey: ["analytics", "sections"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchSectionAnalytics(pageParam),
    getNextPageParam: (page) => page.next,
    retry: false,
  });
  if (report.isError && !report.isFetchNextPageError)
    return <ReadError what="statystyk sekcji" retry={report.refetch} />;
  const sections = report.data?.pages.flatMap((page) => page.rows) ?? [];
  return (
    <div>
      <PageHeader title="Analityka sekcji" description="Wyświetlenia i kliknięcia sekcji na stronie" />
      {report.isLoading ? <LoadingState /> : !sections.length && <p>Brak sekcji.</p>}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => {
          return (
            <Card key={s.id} className="p-4">
              <p className="text-sm font-medium">{getSectionLabel(s.section_type)}</p>
              <p className="text-xs text-muted-foreground mb-3">{s.page}</p>
              <div className="flex gap-4 text-sm">
                <span className="text-muted-foreground">
                  Wyświetlenia: <strong>{s.views}</strong>
                </span>
                <span className="text-muted-foreground">
                  Kliknięcia: <strong>{s.clicks}</strong>
                </span>
              </div>
            </Card>
          );
        })}
      </div>
      {report.isFetchNextPageError ? (
        <ReadError what="kolejnych sekcji" retry={report.fetchNextPage} />
      ) : (
        report.hasNextPage && (
          <Button
            className="mt-4"
            variant="outline"
            disabled={report.isFetching}
            onClick={() => void report.fetchNextPage()}
          >
            Pokaż więcej
          </Button>
        )
      )}
    </div>
  );
}
