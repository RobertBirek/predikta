import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BadgeCheck, Plus, Ban } from "lucide-react";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { DataTable } from "@/features/shared/table/DataTable";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { useHasPermission } from "@/hooks/useHasPermission";
import { adminUsersApi, type AdminUser } from "@/lib/adminUsersApi";
import { listPaymentPlans, type PaymentPlan } from "@/lib/paymentsApi";

type SubscriptionStatus = "active" | "expired" | "revoked";

type SubscriptionRow = {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  plan_id: string;
  plan_name: string | null;
  status: SubscriptionStatus;
  source: string;
  entitlement_keys: string[];
  starts_at: string;
  expires_at: string | null;
};

const STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  active: { label: "Aktywna", variant: "default" },
  expired: { label: "Wygasła", variant: "secondary" },
  revoked: { label: "Odebrana", variant: "destructive" },
};

const SOURCE_LABEL: Record<string, string> = {
  manual: "Ręczna",
  payment: "Płatność",
  subscription: "Subskrypcja",
};

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString("pl-PL") : "Bezterminowo");

export default function SubscriptionsSettingsPage() {
  const { allowed: canManage } = useHasPermission("subscriptions.manage");

  const [rows, setRows] = useState<SubscriptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [plans, setPlans] = useState<PaymentPlan[]>([]);

  const [grantUserId, setGrantUserId] = useState("");
  const [grantPlanId, setGrantPlanId] = useState("");
  const [grantExpiry, setGrantExpiry] = useState("");
  const [granting, setGranting] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase.rpc("list_user_subscriptions" as never, { _limit: 500 } as never)) as unknown as {
      data: SubscriptionRow[] | null;
    };
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchSubscriptions();
  }, [fetchSubscriptions]);

  useEffect(() => {
    if (!canManage) return;
    void (async () => {
      try {
        const [usersResult, planRows] = await Promise.all([adminUsersApi.listUsers(), listPaymentPlans(true)]);
        setUsers(usersResult.users);
        setPlans(planRows);
      } catch (error) {
        notify.error(MSG.LOAD_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
      }
    })();
  }, [canManage]);

  const userLabel = (u: AdminUser) => {
    const name = `${u.profile?.first_name ?? ""} ${u.profile?.last_name ?? ""}`.trim();
    return name ? `${name} (${u.email})` : u.email;
  };

  const handleGrant = async () => {
    if (!grantUserId || !grantPlanId) {
      notify.error(MSG.ACTION_ERROR, "Wybierz użytkownika i plan");
      return;
    }
    setGranting(true);
    try {
      const { error } = await supabase.rpc(
        "grant_user_plan" as never,
        {
          _user_id: grantUserId,
          _plan_id: grantPlanId,
          _expires_at: grantExpiry ? new Date(grantExpiry).toISOString() : null,
        } as never,
      );
      if (error) throw error;
      notify.success(MSG.SAVED, "Plan przyznany użytkownikowi");
      // E-mail SMTP do użytkownika (best-effort; adresat ustalany serwerowo)
      void supabase.functions.invoke("module-notify", {
        body: {
          event: "subscription_granted",
          user_id: grantUserId,
          plan: plans.find((p) => p.id === grantPlanId)?.name ?? "",
        },
      });
      setGrantUserId("");
      setGrantPlanId("");
      setGrantExpiry("");
      void fetchSubscriptions();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setGranting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      const row = rows.find((r) => r.id === id);
      const { error } = await supabase.rpc("revoke_user_plan" as never, { _id: id } as never);
      if (error) throw error;
      notify.success(MSG.SAVED, "Subskrypcja odebrana");
      if (row) {
        void supabase.functions.invoke("module-notify", {
          body: { event: "subscription_revoked", user_id: row.user_id, plan: row.plan_name ?? "" },
        });
      }
      void fetchSubscriptions();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5" /> Przyznaj plan
            </CardTitle>
            <CardDescription>
              Ręcznie nadaj użytkownikowi plan. Entitlementy planu od razu odblokowują powiązane moduły. Plany
              definiujesz w sekcji Płatności.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-4 md:items-end">
              <div className="space-y-2">
                <Label htmlFor="grant-user">Użytkownik</Label>
                <Select value={grantUserId} onValueChange={setGrantUserId}>
                  <SelectTrigger id="grant-user">
                    <SelectValue placeholder="Wybierz użytkownika" />
                  </SelectTrigger>
                  <SelectContent>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {userLabel(u)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="grant-plan">Plan</Label>
                <Select value={grantPlanId} onValueChange={setGrantPlanId}>
                  <SelectTrigger id="grant-plan">
                    <SelectValue placeholder="Wybierz plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans
                      .filter((p) => p.is_active)
                      .map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="grant-expiry">Wygasa (opcjonalnie)</Label>
                <Input
                  id="grant-expiry"
                  type="datetime-local"
                  value={grantExpiry}
                  onChange={(e) => setGrantExpiry(e.target.value)}
                />
              </div>
              <Button onClick={handleGrant} disabled={granting || !grantUserId || !grantPlanId}>
                {granting ? "Przyznawanie…" : "Przyznaj plan"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Pozostaw datę pustą, aby użyć czasu trwania planu (duration_days) lub nadać bezterminowo.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BadgeCheck className="h-5 w-5" /> Subskrypcje użytkowników
          </CardTitle>
          <CardDescription>
            Wszystkie nadane plany (ręczne i z płatności). Odebranie ręcznej subskrypcji natychmiast cofa entitlementy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={rows}
            loading={loading}
            searchPlaceholder="Szukaj subskrypcji..."
            searchableText={(r) => `${r.user_email ?? ""} ${r.user_name ?? ""} ${r.plan_name ?? ""} ${r.status}`}
            emptyTitle="Brak subskrypcji"
            emptyDescription="Nie nadano jeszcze żadnych planów. Przyznaj pierwszy plan powyżej."
            columns={[
              {
                id: "user",
                header: "Użytkownik",
                sortable: true,
                accessor: (r) => r.user_email ?? r.user_id,
                cell: (r) => (
                  <div className="flex flex-col">
                    <span className="font-medium">{r.user_name || "—"}</span>
                    <span className="text-xs text-muted-foreground">{r.user_email ?? r.user_id}</span>
                  </div>
                ),
              },
              { id: "plan", header: "Plan", cell: (r) => r.plan_name ?? "—" },
              {
                id: "entitlements",
                header: "Entitlementy",
                cell: (r) => (
                  <div className="flex flex-wrap gap-1">
                    {(r.entitlement_keys ?? []).length === 0 ? (
                      <span className="text-sm text-muted-foreground">—</span>
                    ) : (
                      r.entitlement_keys.map((k) => (
                        <Badge key={k} variant="outline" className="text-xs">
                          {k}
                        </Badge>
                      ))
                    )}
                  </div>
                ),
              },
              {
                id: "source",
                header: "Źródło",
                cell: (r) => (
                  <span className="text-sm text-muted-foreground">{SOURCE_LABEL[r.source] ?? r.source}</span>
                ),
              },
              {
                id: "status",
                header: "Status",
                cell: (r) => <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>,
              },
              {
                id: "expires",
                header: "Wygasa",
                sortable: true,
                accessor: (r) => r.expires_at ?? "",
                cell: (r) => <span className="text-sm text-muted-foreground">{formatDate(r.expires_at)}</span>,
              },
            ]}
            rowActions={
              canManage
                ? (r) => (
                    <div className="flex justify-end">
                      {r.status === "active" ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setConfirmRevokeId(r.id)}
                          title="Odbierz subskrypcję"
                        >
                          <Ban className="h-4 w-4 text-destructive" />
                        </Button>
                      ) : null}
                    </div>
                  )
                : undefined
            }
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirmRevokeId}
        onOpenChange={(open) => {
          if (!open) setConfirmRevokeId(null);
        }}
        title="Odebrać subskrypcję?"
        description="Status subskrypcji zostanie ustawiony na odebraną, a powiązane entitlementy przestaną obowiązywać. Operacja jest rejestrowana w logu audytu."
        confirmLabel="Odbierz"
        onConfirm={async () => {
          if (confirmRevokeId) await handleRevoke(confirmRevokeId);
          setConfirmRevokeId(null);
        }}
      />
    </div>
  );
}
