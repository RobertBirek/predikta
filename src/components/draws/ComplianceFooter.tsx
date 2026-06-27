import { AlertTriangle, Shield } from "lucide-react";

export default function ComplianceFooter() {
  return (
    <div className="space-y-3 border-t pt-4 mt-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm text-amber-800 dark:text-amber-200">
            <p className="font-medium">Informacja prawna</p>
            <p>
              LOTTO, Multi Multi, Mini Lotto, Eurojackpot, Keno, Joker i inne znaki gier liczbowych są zastrzeżonymi
              znakami towarowymi Totalizatora Sportowego Sp. z o.o.
            </p>
            <p>
              Predikta nie jest powiązana z Totalizatorem Sportowym Sp. z o.o. Znaki są używane wyłącznie w celach
              informacyjnych na podstawie art. 156 ustawy Prawo własności przemysłowej.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Shield className="h-3.5 w-3.5" />
        <span>
          Narzędzie analityczno-edukacyjne. Generator liczb służy wyłącznie celom rozrywkowym. Wyniki gier liczbowych są
          losowe — żadne narzędzie statystyczne ani AI nie jest w stanie ich przewidzieć z gwarantowaną skutecznością.
          Predikta nie gwarantuje żadnych wygranych.
        </span>
      </div>
    </div>
  );
}
