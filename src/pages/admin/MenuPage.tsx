import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import { fetchMenuItems, createMenuItem, deleteMenuItem, type MenuItem } from "@/features/menu/api";
import { notify } from "@/features/shared/helpers/messages";

export default function MenuPage() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [_loading, setLoading] = useState(true);
  const [newLabel, setNewLabel] = useState("");
  const [newHref, setNewHref] = useState("");
  const [newExternal, setNewExternal] = useState(false);
  const [newLocation, setNewLocation] = useState<"navbar" | "footer">("navbar");

  const load = () => {
    setLoading(true);
    fetchMenuItems()
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async () => {
    if (!newLabel.trim() || !newHref.trim()) return;
    await createMenuItem({
      location: newLocation,
      label: newLabel.trim(),
      href: newHref.trim(),
      is_external: newExternal,
    });
    setNewLabel("");
    setNewHref("");
    setNewExternal(false);
    notify.success("Pozycja dodana");
    load();
  };

  const handleDelete = async (id: string) => {
    await deleteMenuItem(id);
    load();
  };

  const navbarItems = items.filter((i) => i.location === "navbar");
  const footerItems = items.filter((i) => i.location === "footer");

  return (
    <div>
      <PageHeader title="Menu" description="Zarządzaj pozycjami w navbarze i footerze" />

      <SettingsSection title="Dodaj pozycję">
        <div className="flex items-end gap-3 flex-wrap">
          <Select value={newLocation} onValueChange={(v) => setNewLocation(v as "navbar" | "footer")}>
            <SelectTrigger aria-label="Położenie w menu" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="navbar">Navbar</SelectItem>
              <SelectItem value="footer">Footer</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex-1 min-w-[120px]">
            <Input placeholder="Etykieta" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
          </div>
          <div className="flex-1 min-w-[120px]">
            <Input placeholder="Link (URL lub /ścieżka)" value={newHref} onChange={(e) => setNewHref(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={newExternal} onCheckedChange={(v) => setNewExternal(!!v)} />
            External
          </label>
          <Button onClick={handleAdd} disabled={!newLabel.trim() || !newHref.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj
          </Button>
        </div>
      </SettingsSection>

      <Tabs defaultValue="navbar" className="mt-6">
        <TabsList>
          <TabsTrigger value="navbar">Navbar ({navbarItems.length})</TabsTrigger>
          <TabsTrigger value="footer">Footer ({footerItems.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="navbar" className="mt-4 space-y-2">
          {navbarItems.map((item, i) => (
            <div key={item.id} className="flex items-center justify-between rounded-lg border p-3">
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
                <p className="text-sm font-medium">{item.label}</p>
                <code className="text-xs text-muted-foreground">{item.href}</code>
                {item.is_external && <span className="text-xs text-muted-foreground">(external)</span>}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                onClick={() => handleDelete(item.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {navbarItems.length === 0 && <p className="text-sm text-muted-foreground">Brak pozycji w navbarze.</p>}
        </TabsContent>
        <TabsContent value="footer" className="mt-4 space-y-2">
          {footerItems.map((item, i) => (
            <div key={item.id} className="flex items-center justify-between rounded-lg border p-3">
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
                <p className="text-sm font-medium">{item.label}</p>
                <code className="text-xs text-muted-foreground">{item.href}</code>
                {item.is_external && <span className="text-xs text-muted-foreground">(external)</span>}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                onClick={() => handleDelete(item.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {footerItems.length === 0 && <p className="text-sm text-muted-foreground">Brak pozycji w footerze.</p>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
