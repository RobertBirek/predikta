import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Inbox, RefreshCw, RotateCcw } from "lucide-react";
import { DataTable } from "@/features/shared/table/DataTable";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { useUserRole } from "@/hooks/useUserRole";

type OutboxStatus = "pending" | "sending" | "sent" | "failed";

type OutboxRow = {
  id: string;
  to_email: string;
  subject: string;
  context: string;
  status: OutboxStatus;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
};

const STATUS: Record<OutboxStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Oczekuje", variant: "outline" },
  sending: { label: "Wysyłanie", variant: "secondary" },
  sent: { label: "Wysłany", variant: "default" },
  failed: { label: "Błąd", variant: "destructive" },
};

const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString("pl-PL") : "—");

export default function EmailOutboxPage() {
  const { isAdmin: canRetry } = useUserRole();

  const [rows, setRows] = useState<OutboxRow[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [confirmRetryAll, setConfirmRetryAll] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const statusArg = statusFilter === "all" ? null : statusFilter;
    const [list, st] = await Promise.all([
      supabase.rpc("list_email_outbox" as never, { _limit: 200, _status: statusArg } as never) as unknown as Promise<{
        data: OutboxRow[] | null;
      }>,
      supabase.rpc("email_outbox_stats" as never) as unknown as Promise<{
        data: { status: string; count: number }[] | null;
      }>,
    ]);
    setRows(list.data ?? []);
    const map: Record<string, number> = {};
    for (const s of st.data ?? []) map[s.status] = Number(s.count);
    setStats(map);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleRetry = async (id: string | null) => {
    try {
      const { data, error } = (await supabase.rpc("retry_failed_emails" as never, { _id: id } as never)) as unknown as {
        data: number | null;
        error: unknown;
      };
      if (error) throw error;
      notify.success(MSG.SAVED, `Ponowiono wiadomości: ${data ?? 0}`);
      void fetchData();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const total = Object.values(stats).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Inbox className="h-5 w-5" /> Kolejka e-mail
            </CardTitle>
            <CardDescription>
              Wiadomości w kolejce wysyłki SMTP (m.in. masowe ogłoszenia). Worker przetwarza je wsadami co minutę.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void fetchData()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Odśwież
            </Button>
            {canRetry && (stats.failed ?? 0) > 0 && (
              <Button variant="outline" size="sm" onClick={() => setConfirmRetryAll(true)}>
                <RotateCcw className="mr-2 h-4 w-4" /> Ponów wszystkie nieudane ({stats.failed})
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatCard label="Razem" value={total} />
            {(Object.keys(STATUS) as OutboxStatus[]).map((s) => (
              <StatCard key={s} label={STATUS[s].label} value={stats[s] ?? 0} />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Status wysyłki" className="h-9 w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Wszystkie statusy</SelectItem>
                {(Object.keys(STATUS) as OutboxStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DataTable
            rows={rows}
            loading={loading}
            searchPlaceholder="Szukaj po adresie / temacie..."
            searchableText={(r) => `${r.to_email} ${r.subject} ${r.context}`}
            emptyTitle="Kolejka jest pusta"
            emptyDescription="Brak wiadomości dla wybranego filtra."
            columns={[
              {
                id: "to",
                header: "Odbiorca",
                sortable: true,
                accessor: (r) => r.to_email,
                className: "font-medium",
                cell: (r) => r.to_email,
              },
              { id: "subject", header: "Temat", cell: (r) => <span className="text-sm">{r.subject}</span> },
              {
                id: "context",
                header: "Kontekst",
                cell: (r) => <span className="text-xs text-muted-foreground">{r.context || "—"}</span>,
              },
              {
                id: "status",
                header: "Status",
                cell: (r) => <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>,
              },
              {
                id: "attempts",
                header: "Próby",
                cell: (r) => (
                  <span className="text-sm text-muted-foreground">
                    {r.attempts}/{r.max_attempts}
                  </span>
                ),
              },
              {
                id: "created",
                header: "Utworzono",
                sortable: true,
                accessor: (r) => r.created_at,
                cell: (r) => <span className="text-sm text-muted-foreground">{formatTime(r.created_at)}</span>,
              },
              {
                id: "error",
                header: "Błąd",
                cell: (r) =>
                  r.last_error ? (
                    <span className="text-xs text-destructive" title={r.last_error}>
                      {r.last_error.slice(0, 40)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  ),
              },
            ]}
            rowActions={
              canRetry
                ? (r) => (
                    <div className="flex justify-end">
                      {r.status === "failed" && (
                        <Button variant="ghost" size="sm" onClick={() => void handleRetry(r.id)} title="Ponów wysyłkę">
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  )
                : undefined
            }
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmRetryAll}
        onOpenChange={setConfirmRetryAll}
        title="Ponowić wszystkie nieudane?"
        description="Wszystkie wiadomości ze statusem „Błąd” wrócą do kolejki (status oczekujący, licznik prób wyzerowany). Worker spróbuje wysłać je ponownie."
        confirmLabel="Ponów wszystkie"
        onConfirm={async () => {
          await handleRetry(null);
          setConfirmRetryAll(false);
        }}
      />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  );
}
