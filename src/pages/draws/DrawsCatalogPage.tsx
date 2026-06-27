import { useState } from "react";
import { useDrawCatalog } from "@/features/domains/draws/hooks";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Ticket, Gamepad2, Gift, Search } from "lucide-react";

function formatCurrency(amount: number | null): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(amount);
}

function CatalogCard({
  item,
}: {
  item: {
    id: string;
    name: string;
    price: number | null;
    highest_win: number | null;
    description: string | null;
    status: string | null;
  };
}) {
  return (
    <div className="rounded-xl border bg-card p-4 space-y-2 hover:border-primary/50 transition-colors">
      <div className="font-medium">{item.name}</div>
      {item.description && <div className="text-sm text-muted-foreground line-clamp-2">{item.description}</div>}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Cena: {formatCurrency(item.price)}</span>
        <span className="font-mono text-amber-600">do {formatCurrency(item.highest_win)}</span>
      </div>
      {item.status && (
        <span className="inline-block text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">{item.status}</span>
      )}
    </div>
  );
}

export default function DrawsCatalogPage() {
  const [tab, setTab] = useState("scratch");
  const { data: items, isLoading } = useDrawCatalog(tab);

  const tabLabels: Record<string, { label: string; icon: React.ReactNode }> = {
    scratch: { label: "Zdrapki", icon: <Gift className="h-3.5 w-3.5" /> },
    little_game: { label: "Gierki", icon: <Gamepad2 className="h-3.5 w-3.5" /> },
    instant_ticket: { label: "Ekspres Losy", icon: <Ticket className="h-3.5 w-3.5" /> },
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Katalog"
        description="Dane z publicznego API LOTTO. Predikta nie sprzedaje losów, nie przyjmuje stawek i nie pośredniczy w udziale w grach."
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <p className="text-sm text-amber-800 dark:text-amber-200">
          Katalog danych z publicznego API. Informacje o zdrapkach, gierkach i Ekspres Losach. Predikta nie sprzedaje
          losów, nie przyjmuje stawek i nie pośredniczy w udziale w grach.
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          {Object.entries(tabLabels).map(([key, val]) => (
            <TabsTrigger key={key} value={key}>
              {val.icon}
              {val.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {Object.keys(tabLabels).map((key) => (
          <TabsContent key={key} value={key} className="mt-2">
            {isLoading ? (
              <LoadingState title={`Ładowanie ${tabLabels[key].label.toLowerCase()}`} />
            ) : !items?.length ? (
              <EmptyState
                title="Brak danych"
                description={`Brak pozycji w kategorii ${tabLabels[key].label.toLowerCase()}. Uruchom synchronizację w panelu admina.`}
                icon={<Search className="h-8 w-8" />}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {items.map((item) => (
                  <CatalogCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <div className="text-xs text-muted-foreground border-t pt-4 mt-6">
        LOTTO, Multi Multi, Mini Lotto, Eurojackpot, Keno, Joker i inne znaki gier liczbowych są zastrzeżonymi znakami
        towarowymi Totalizatora Sportowego Sp. z o.o. Predikta nie jest powiązana z Totalizatorem Sportowym Sp. z o.o.
        Znaki są używane wyłącznie w celach informacyjnych na podstawie art. 156 ustawy Prawo własności przemysłowej.
      </div>
    </div>
  );
}
