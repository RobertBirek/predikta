import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2 } from "lucide-react";
import {
  fetchAutomations,
  createAutomation,
  deleteAutomation,
  fetchLogs,
  AUTOMATION_EVENTS,
  type WebhookAutomation,
  type AutomationLog,
} from "@/features/automations/api";
import { notify } from "@/features/shared/helpers/messages";

function LogsView({ automationId }: { automationId: string }) {
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open) {
      fetchLogs(automationId).then((rows) =>
        setLogs((rows ?? []).map((r) => ({ ...r, payload: r.payload as Record<string, unknown> }))),
      );
    }
  }, [automationId, open]);

  return (
    <Tabs value={open ? "logs" : ""} onValueChange={(v) => setOpen(v === "logs")}>
      <TabsList>
        <TabsTrigger value="logs">Logi ({logs.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="logs" className="space-y-2 mt-4">
        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak logów.</p>
        ) : (
          logs.map((l) => (
            <Card key={l.id} className="p-3 text-xs">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${l.success ? "bg-green-500" : "bg-destructive"}`}
                />
                <span className="font-mono">{l.event}</span>
                <span className="text-muted-foreground">{l.response_status && `HTTP ${l.response_status}`}</span>
                <span className="ml-auto text-muted-foreground">{new Date(l.created_at).toLocaleString("pl-PL")}</span>
              </div>
              {l.response_body && (
                <pre className="text-[10px] text-muted-foreground mt-1 max-h-20 overflow-y-auto">{l.response_body}</pre>
              )}
            </Card>
          ))
        )}
      </TabsContent>
    </Tabs>
  );
}

export default function AutomationsPage() {
  const [automations, setAutomations] = useState<WebhookAutomation[]>([]);
  const [newName, setNewName] = useState("");
  const [newEvent, setNewEvent] = useState("contact_submission");
  const [newUrl, setNewUrl] = useState("");

  const load = () =>
    fetchAutomations().then((rows) =>
      setAutomations((rows ?? []).map((r) => ({ ...r, headers: r.headers as Record<string, string> }))),
    );
  useEffect(() => {
    load();
  }, []);

  const handleAdd = async () => {
    if (!newName.trim() || !newUrl.trim()) return;
    await createAutomation({ name: newName.trim(), event: newEvent, target_url: newUrl.trim() });
    setNewName("");
    setNewUrl("");
    load();
    notify.success("Automatyzacja dodana");
  };

  const handleDelete = async (id: string) => {
    await deleteAutomation(id);
    load();
  };

  return (
    <div>
      <PageHeader title="Automatyzacje webhook" description="Wyślij webhook przy określonych zdarzeniach" />

      <Card className="p-4 mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[150px]">
            <label className="text-xs text-muted-foreground mb-1 block">Nazwa</label>
            <Input placeholder="Powiadom Slack" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <div className="w-48">
            <label className="text-xs text-muted-foreground mb-1 block">Zdarzenie</label>
            <Select value={newEvent} onValueChange={setNewEvent}>
              <SelectTrigger aria-label="Zdarzenie uruchamiające automatyzację">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AUTOMATION_EVENTS.map((e) => (
                  <SelectItem key={e.value} value={e.value}>
                    {e.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground mb-1 block">URL webhook</label>
            <Input
              placeholder="https://hooks.slack.com/..."
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
          </div>
          <Button onClick={handleAdd} disabled={!newName.trim() || !newUrl.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj
          </Button>
        </div>
      </Card>

      <div className="space-y-3">
        {automations.map((a) => (
          <Card key={a.id} className="p-4">
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-sm font-medium">{a.name}</p>
                <p className="text-xs text-muted-foreground">
                  {AUTOMATION_EVENTS.find((e) => e.value === a.event)?.label} → {a.target_url}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive"
                  onClick={() => handleDelete(a.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <LogsView automationId={a.id} />
          </Card>
        ))}
      </div>
    </div>
  );
}
