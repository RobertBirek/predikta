import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { CheckCircle2, XCircle } from "lucide-react";

export default function DataSourceComparisonTable() {
  return (
    <Card className="bg-muted/30">
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Porównanie źródeł danych</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                <th className="text-left py-1.5 pr-3 text-muted-foreground font-medium">Zawartość</th>
                <th className="text-center py-1.5 px-2 font-medium">Seed</th>
                <th className="text-center py-1.5 px-2 font-medium">Backup</th>
                <th className="text-center py-1.5 px-2 font-medium">Pełny restore</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Uprawnienia i role", true, true, true],
                ["Konfiguracja aplikacji", true, true, true],
                ["Profile użytkowników", false, true, true],
                ["Grupy", false, true, true],
                ["Audit log", false, true, true],
                ["Dane branding", true, true, true],
                ["Hasła użytkowników", false, false, false],
                ["Pliki storage", false, true, true],
              ].map(([label, seed, backup, full]) => (
                <tr key={label as string} className="border-b last:border-0">
                  <td className="py-1.5 pr-3 text-muted-foreground">{label as string}</td>
                  <td className="text-center py-1.5 px-2">{seed ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                  <td className="text-center py-1.5 px-2">{backup ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                  <td className="text-center py-1.5 px-2">{full ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
