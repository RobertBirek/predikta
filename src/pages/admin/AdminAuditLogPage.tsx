import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Download } from "lucide-react";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { exportAuditLogsToCsv } from "@/lib/csvExport";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { DataTable } from "@/features/shared/table/DataTable";

type AuditLog = {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
};

type UserInfo = { id: string; email: string; first_name: string; last_name: string };

const ACTION_LABELS: Record<string, string> = {
  "user.login": "Logowanie",
  "user.logout": "Wylogowanie",
  "user.created": "Utworzenie użytkownika",
  "user.invited": "Zaproszenie",
  "user.activated": "Aktywacja konta",
  "user.deactivated": "Dezaktywacja konta",
  "user.soft_deleted": "Usunięcie konta",
  "user.restored": "Przywrócenie konta",
  "user.password_reset": "Reset hasła",
  "user.role_changed": "Zmiana roli",
  "user.groups_changed": "Zmiana grup",
  "settings.updated": "Zmiana ustawień",
  "branding.updated": "Zmiana brandingu",
  "profile.updated": "Aktualizacja profilu",
};

const ACTION_COLORS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  "user.login": "default",
  "user.created": "default",
  "user.activated": "default",
  "user.deactivated": "secondary",
  "user.soft_deleted": "destructive",
  "user.restored": "default",
  "user.role_changed": "outline",
  "settings.updated": "outline",
};

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("all");
  const [userMap, setUserMap] = useState<Record<string, UserInfo>>({});

  useEffect(() => {
    const fetchLogs = async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000);

      if (!error && data) {
        setLogs(data as AuditLog[]);

        const userIds = [...new Set(data.map((l) => l.user_id).filter((userId): userId is string => userId !== null))];
        if (userIds.length > 0) {
          const { data: profiles } = await supabase
            .from("profiles")
            .select("user_id, first_name, last_name")
            .in("user_id", userIds);

          const map: Record<string, UserInfo> = {};
          if (profiles) {
            profiles.forEach((p: { user_id: string; first_name: string | null; last_name: string | null }) => {
              map[p.user_id] = {
                id: p.user_id,
                email: "",
                first_name: p.first_name || "",
                last_name: p.last_name || "",
              };
            });
          }
          setUserMap(map);
        }
      }
      setLoading(false);
    };
    fetchLogs();
  }, []);

  const uniqueActions = useMemo(() => {
    return [...new Set(logs.map((l) => l.action))].sort();
  }, [logs]);

  const actionFiltered = useMemo(() => {
    return actionFilter === "all" ? logs : logs.filter((log) => log.action === actionFilter);
  }, [logs, actionFilter]);

  const userNameText = (userId: string | null) => {
    if (!userId) return "System";
    const u = userMap[userId];
    if (!u) return `${userId.slice(0, 8)}…`;
    return `${u.first_name} ${u.last_name}`.trim() || `${userId.slice(0, 8)}…`;
  };

  const getActionBadge = (action: string) => {
    const label = ACTION_LABELS[action] || action;
    const variant = ACTION_COLORS[action] || "secondary";
    return <Badge variant={variant}>{label}</Badge>;
  };

  const getUserName = (userId: string | null) => {
    if (!userId) return <span className="text-muted-foreground text-xs">System</span>;
    const u = userMap[userId];
    if (!u) return <span className="text-muted-foreground text-xs font-mono">{userId.slice(0, 8)}…</span>;
    const name = `${u.first_name} ${u.last_name}`.trim();
    return name || <span className="text-muted-foreground text-xs font-mono">{userId.slice(0, 8)}…</span>;
  };

  const formatDetails = (details: Record<string, unknown>) => {
    if (!details || Object.keys(details).length === 0) return "—";
    return Object.entries(details)
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
      .join(", ");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Logi aktywności"
        description={`Historia działań w systemie (${actionFiltered.length})`}
        actions={
          <Button variant="outline" size="sm" onClick={() => exportAuditLogsToCsv(actionFiltered)}>
            <Download className="h-4 w-4 mr-2" /> Eksport CSV
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <DataTable
            rows={actionFiltered}
            loading={loading}
            searchPlaceholder="Szukaj po użytkowniku, akcji, szczegółach..."
            searchableText={(log) =>
              `${ACTION_LABELS[log.action] || log.action} ${log.action} ${userNameText(log.user_id)} ${log.entity_type ?? ""} ${log.entity_id ?? ""} ${JSON.stringify(log.details)}`
            }
            emptyTitle="Brak logów aktywności"
            emptyDescription="Brak wyników dla wybranych filtrów."
            pageSizeOptions={[10, 25, 50, 100]}
            filters={
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger aria-label="Rodzaj akcji" className="w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Wszystkie akcje</SelectItem>
                  {uniqueActions.map((a) => (
                    <SelectItem key={a} value={a}>
                      {ACTION_LABELS[a] || a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
            columns={[
              {
                id: "created_at",
                header: "Data",
                sortable: true,
                accessor: (log) => log.created_at,
                className: "text-sm text-muted-foreground whitespace-nowrap",
                cell: (log) => format(new Date(log.created_at), "dd.MM.yyyy HH:mm", { locale: pl }),
              },
              { id: "user", header: "Użytkownik", className: "font-medium", cell: (log) => getUserName(log.user_id) },
              {
                id: "action",
                header: "Akcja",
                sortable: true,
                accessor: (log) => log.action,
                cell: (log) => getActionBadge(log.action),
              },
              {
                id: "ip",
                header: "IP",
                className: "text-sm text-muted-foreground font-mono",
                cell: (log) => log.ip_address || "—",
              },
              {
                id: "entity",
                header: "Obiekt",
                className: "text-sm",
                cell: (log) =>
                  log.entity_type ? (
                    <span>
                      {log.entity_type}
                      {log.entity_id ? `: ${log.entity_id.slice(0, 8)}…` : ""}
                    </span>
                  ) : (
                    "—"
                  ),
              },
              {
                id: "details",
                header: "Szczegóły",
                className: "text-sm text-muted-foreground max-w-xs truncate",
                cell: (log) => formatDetails(log.details),
              },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
