import { useMemo, useState } from "react";
import { useDrawLocations } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { MapPin, Search, Phone, Mail, Clock } from "lucide-react";

type LocationHour = {
  day?: number | string | null;
  openHour?: string | null;
  closeHour?: string | null;
};

function formatHours(hours: LocationHour[] | null | undefined): string {
  if (!hours?.length) return "Brak danych";
  return hours
    .map(
      (h) =>
        `${["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "So"][h.day as number] ?? h.day}: ${h.openHour ?? "—"}–${h.closeHour ?? "—"}`,
    )
    .join(", ");
}

export default function DrawsLocationsPage() {
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const { data: allLocations, isLoading } = useDrawLocations();

  const locations = useMemo(() => {
    let filtered = allLocations ?? [];
    if (typeFilter !== "all") filtered = filtered.filter((l) => l.location_type === typeFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter((l) => l.city?.toLowerCase().includes(q) || l.name?.toLowerCase().includes(q));
    }
    return filtered;
  }, [allLocations, typeFilter, searchQuery]);

  return (
    <div className="space-y-4">
      <PageHeader title="Lokalizacje" description="Punkty LOTTO i oddziały Totalizatora Sportowego." />

      <div className="flex gap-2 flex-wrap items-center">
        <button
          aria-pressed={typeFilter === "all"}
          onClick={() => setTypeFilter("all")}
          className={`px-3 py-1 rounded text-sm ${typeFilter === "all" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Wszystkie
        </button>
        <button
          aria-pressed={typeFilter === "point"}
          onClick={() => setTypeFilter("point")}
          className={`px-3 py-1 rounded text-sm ${typeFilter === "point" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Punkty LOTTO
        </button>
        <button
          aria-pressed={typeFilter === "department"}
          onClick={() => setTypeFilter("department")}
          className={`px-3 py-1 rounded text-sm ${typeFilter === "department" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
        >
          Oddziały
        </button>
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            aria-label="Szukaj miasta"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Szukaj miasta..."
            className="pl-8 pr-3 py-1.5 rounded border text-sm bg-background w-48"
          />
        </div>
      </div>

      {isLoading ? (
        <LoadingState title="Ładowanie lokalizacji" />
      ) : !locations.length ? (
        <EmptyState
          title="Brak lokalizacji"
          description={searchQuery ? "Brak wyników wyszukiwania." : "Uruchom synchronizację w panelu admina."}
          icon={<MapPin className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {locations.map((loc) => (
            <div key={loc.id} className="rounded-xl border bg-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{loc.name}</div>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded ${loc.location_type === "department" ? "bg-blue-100 text-blue-700 dark:bg-blue-900" : "bg-muted text-muted-foreground"}`}
                  >
                    {loc.location_type === "department" ? "Oddział" : "Punkt"}
                  </span>
                </div>
              </div>
              {loc.address && <div className="text-sm text-muted-foreground">{loc.address}</div>}
              {loc.city && (
                <div className="text-sm text-muted-foreground flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {loc.city}
                </div>
              )}
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                {loc.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {loc.phone}
                  </span>
                )}
                {loc.email && (
                  <span className="flex items-center gap-1">
                    <Mail className="h-3 w-3" />
                    {loc.email}
                  </span>
                )}
              </div>
              {loc.opening_hours?.length ? (
                <div className="text-xs text-muted-foreground flex items-start gap-1">
                  <Clock className="h-3 w-3 mt-0.5 shrink-0" />
                  <span>{formatHours(loc.opening_hours as LocationHour[] | null)}</span>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <div className="text-xs text-muted-foreground border-t pt-4 mt-2">
        Dane lokalizacji pochodzą z publicznego API LOTTO OpenAPI. Predikta nie kieruje do zakupu kuponów.
      </div>
    </div>
  );
}
