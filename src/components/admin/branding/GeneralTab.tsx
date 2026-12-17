import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sun, Moon, Monitor } from "lucide-react";
import type { BrandingRow } from "@/hooks/useBrandingSettings";

export default function GeneralTab({
  branding,
  onUpdate,
}: {
  branding: BrandingRow | null;
  onUpdate: (field: string, value: string) => void;
}) {
  return (
    <div className="mt-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Tożsamość aplikacji</CardTitle>
          <CardDescription>Nazwa i opis widoczne w interfejsie</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="app-name">Nazwa aplikacji</Label>
            <Input
              id="app-name"
              value={branding?.app_name || ""}
              onChange={(e) => onUpdate("app_name", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="app-description">Opis</Label>
            <Input
              id="app-description"
              value={branding?.app_description || ""}
              onChange={(e) => onUpdate("app_description", e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Domyślny motyw</CardTitle>
          <CardDescription>Motyw wyświetlany nowym użytkownikom i gościom</CardDescription>
        </CardHeader>
        <CardContent>
          <Select value={branding?.default_theme || "system"} onValueChange={(v) => onUpdate("default_theme", v)}>
            <SelectTrigger aria-label="Domyślny motyw" className="w-full max-w-[280px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="system">
                <span className="flex items-center gap-2">
                  <Monitor className="h-4 w-4" /> Systemowy
                </span>
              </SelectItem>
              <SelectItem value="light">
                <span className="flex items-center gap-2">
                  <Sun className="h-4 w-4" /> Jasny
                </span>
              </SelectItem>
              <SelectItem value="dark">
                <span className="flex items-center gap-2">
                  <Moon className="h-4 w-4" /> Ciemny
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>
    </div>
  );
}
