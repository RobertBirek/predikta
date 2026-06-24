import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Upload } from "lucide-react";

export default function DrawsImportPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Import" description="Importuj dane losowań i wyniki z plików CSV." />
      <div className="rounded-xl border p-8 text-center">
        <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
        <EmptyState
          title="Funkcjonalność w przygotowaniu"
          description="Import CSV będzie dostępny w kolejnej iteracji modułu."
        />
      </div>
    </div>
  );
}
