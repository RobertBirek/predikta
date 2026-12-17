import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton dashboardu draws: odwzorowuje siatkę strony (hero, karty gier,
 * wykres, ostatnie wyniki), żeby loading nie zmieniał układu po doładowaniu.
 */
export function DrawsDashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-busy="true" aria-label="Ładowanie przeglądu losowań">
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-9 w-40" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-lg" />
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-36 w-full rounded-lg" />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 w-full rounded-lg lg:col-span-2" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    </div>
  );
}
