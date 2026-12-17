import { useEffect, useState, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import {
  Loader2,
  LogIn,
  LogOut,
  UserCog,
  Shield,
  FolderOpen,
  Palette,
  Settings,
  CalendarIcon,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { PageHeader } from "@/features/shared/ui/PageHeader";

type AuditLog = {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
  ip_address: string | null;
};

const ACTION_CONFIG: Record<
  string,
  { label: string; icon: React.ElementType; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  "user.login": { label: "Logowanie", icon: LogIn, variant: "default" },
  "user.logout": { label: "Wylogowanie", icon: LogOut, variant: "secondary" },
  "profile.updated": { label: "Zmiana profilu", icon: UserCog, variant: "outline" },
  "user.role_changed": { label: "Zmiana roli", icon: Shield, variant: "secondary" },
  "user.groups_changed": { label: "Zmiana grup", icon: FolderOpen, variant: "secondary" },
  "user.activated": { label: "Aktywacja konta", icon: LogIn, variant: "default" },
  "user.deactivated": { label: "Dezaktywacja konta", icon: LogOut, variant: "destructive" },
  "user.password_reset": { label: "Reset hasła", icon: Shield, variant: "outline" },
  "settings.updated": { label: "Zmiana ustawień", icon: Settings, variant: "outline" },
  "branding.updated": { label: "Zmiana brandingu", icon: Palette, variant: "outline" },
};

const ACTION_OPTIONS = [
  { value: "all", label: "Wszystkie" },
  ...Object.entries(ACTION_CONFIG).map(([value, { label }]) => ({ value, label })),
];

const PAGE_SIZE = 20;

export default function UserLogsPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!user) return;
    const fetchLogs = async () => {
      setLoading(true);
      let q = supabase
        .from("audit_logs")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: sortDir === "asc" })
        .limit(500);

      if (actionFilter !== "all") q = q.eq("action", actionFilter);
      if (dateFrom) q = q.gte("created_at", dateFrom.toISOString());
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        q = q.lte("created_at", end.toISOString());
      }

      const { data } = await q;
      if (data) setLogs(data as AuditLog[]);
      setPage(1);
      setLoading(false);
    };
    fetchLogs();
  }, [user, actionFilter, dateFrom, dateTo, sortDir]);

  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const paginatedLogs = useMemo(() => logs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [logs, page]);

  const clearFilters = () => {
    setActionFilter("all");
    setDateFrom(undefined);
    setDateTo(undefined);
    setSortDir("desc");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Logi aktywności" description="Historia Twoich działań w systemie" />

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Typ zdarzenia</label>
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger aria-label="Rodzaj akcji" className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTION_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Od</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-[150px] justify-start text-left font-normal",
                      !dateFrom && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateFrom ? format(dateFrom, "dd.MM.yyyy") : "Wybierz"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateFrom}
                    onSelect={setDateFrom}
                    locale={pl}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Do</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn("w-[150px] justify-start text-left font-normal", !dateTo && "text-muted-foreground")}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateTo ? format(dateTo, "dd.MM.yyyy") : "Wybierz"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateTo}
                    onSelect={setDateTo}
                    locale={pl}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <Button
              variant="outline"
              size="icon"
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
              title="Zmień kolejność"
            >
              <ArrowUpDown className="h-4 w-4" />
            </Button>

            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Wyczyść filtry
            </Button>

            <span className="ml-auto text-xs text-muted-foreground">{logs.length} zdarzeń</span>
          </div>
        </CardContent>
      </Card>

      {/* Logs list */}
      <Card>
        <CardHeader>
          <CardTitle>Historia</CardTitle>
          <CardDescription>
            Strona {page} z {totalPages}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak zdarzeń spełniających kryteria</p>
          ) : (
            <div className="space-y-2">
              {paginatedLogs.map((log) => {
                const config = ACTION_CONFIG[log.action] || {
                  label: log.action,
                  icon: Settings,
                  variant: "outline" as const,
                };
                const Icon = config.icon;

                return (
                  <div key={log.id} className="flex items-center gap-3 rounded-lg border p-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted flex-shrink-0">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant={config.variant}>{config.label}</Badge>
                        {log.details && Object.keys(log.details).length > 0 && (
                          <span className="text-xs text-muted-foreground truncate">
                            {log.action === "user.login" && log.details.method
                              ? `metoda: ${log.details.method}`
                              : JSON.stringify(log.details).slice(0, 60)}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString("pl-PL", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm text-muted-foreground">
                {page} / {totalPages}
              </span>
              <Button variant="outline" size="icon" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
