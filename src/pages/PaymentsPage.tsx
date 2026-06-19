import { useEffect, useMemo, useState } from "react";
import { Coffee, CreditCard, ExternalLink, Loader2, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { notify } from "@/features/shared/helpers/messages";
import {
  createCheckoutSession,
  isActiveEntitlement,
  listMyEntitlements,
  listMyPaymentTransactions,
  listPaymentMappings,
  listPaymentPlans,
  listPaymentProviders,
  planById,
  providerById,
  type PaymentMapping,
  type PaymentPlan,
  type PaymentProvider,
  type PaymentTransaction,
  type UserPlanEntitlement,
} from "@/lib/paymentsApi";
import { isSafePublicHttpsUrl } from "@/lib/urlValidation";

function money(amount: number, currency: string) {
  return `${amount.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: "oczekuje",
    succeeded: "opłacone",
    failed: "błąd",
    refunded: "zwrot",
    unmatched: "nierozpoznane",
    active: "aktywny",
    expired: "wygasł",
    revoked: "cofnięty",
  };
  return labels[status] ?? status;
}

function CheckoutButton({ mapping, provider, plan: _plan }: { mapping: PaymentMapping; provider: PaymentProvider; plan: PaymentPlan }) {
  const [loading, setLoading] = useState(false);

  async function startCheckout() {
    if (provider.provider_type === "buymeacoffee") {
      const supportUrl = typeof provider.public_config.support_url === "string" ? provider.public_config.support_url : "";
      if (supportUrl && isSafePublicHttpsUrl(supportUrl)) window.open(supportUrl, "_blank", "noopener,noreferrer");
      return;
    }

    setLoading(true);
    try {
      const session = await createCheckoutSession(mapping.id);
      window.location.assign(session.checkoutUrl);
    } catch (error) {
      notify.error("Nie udało się uruchomić płatności", error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button onClick={startCheckout} disabled={loading}>
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : provider.provider_type === "buymeacoffee" ? <Coffee className="mr-2 h-4 w-4" /> : <CreditCard className="mr-2 h-4 w-4" />}
      {provider.provider_type === "buymeacoffee" ? "Wesprzyj" : "Przejdź do płatności"}
      {provider.provider_type === "buymeacoffee" && <ExternalLink className="ml-2 h-3.5 w-3.5" />}
    </Button>
  );
}

export default function PaymentsPage() {
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<PaymentProvider[]>([]);
  const [plans, setPlans] = useState<PaymentPlan[]>([]);
  const [mappings, setMappings] = useState<PaymentMapping[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [entitlements, setEntitlements] = useState<UserPlanEntitlement[]>([]);

  useEffect(() => {
    async function load() {
      try {
        const [providerRows, planRows, mappingRows, transactionRows, entitlementRows] = await Promise.all([
          listPaymentProviders(),
          listPaymentPlans(),
          listPaymentMappings(),
          listMyPaymentTransactions(),
          listMyEntitlements(),
        ]);
        setProviders(providerRows.filter((provider) => provider.is_enabled));
        setPlans(planRows);
        setMappings(mappingRows.filter((mapping) => mapping.checkout_enabled));
        setTransactions(transactionRows);
        setEntitlements(entitlementRows);
      } catch (error) {
        notify.error("Nie udało się pobrać płatności", error instanceof Error ? error.message : undefined);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const providersMap = useMemo(() => providerById(providers), [providers]);
  const plansMap = useMemo(() => planById(plans), [plans]);
  const activeEntitlements = entitlements.filter(isActiveEntitlement);
  const checkoutOptions = mappings
    .map((mapping) => ({ mapping, provider: providersMap.get(mapping.provider_id), plan: plansMap.get(mapping.plan_id) }))
    .filter((entry): entry is { mapping: PaymentMapping; provider: PaymentProvider; plan: PaymentPlan } => !!entry.provider && !!entry.plan);

  if (loading) return <LoadingState title="Ładowanie płatności" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Płatności"
        description="Zarządzaj swoim planem, wsparciem i historią płatności."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4" />
              Aktywny dostęp
            </CardTitle>
            <CardDescription>Plan i entitlementy przypisane do konta.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeEntitlements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Brak aktywnego planu.</p>
            ) : activeEntitlements.map((entitlement) => {
              const plan = plansMap.get(entitlement.plan_id);
              return (
                <div key={entitlement.id} className="rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{plan?.name ?? "Plan"}</p>
                    <Badge>{statusLabel(entitlement.status)}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Provider: {entitlement.provider_key}
                    {entitlement.expires_at ? ` · ważny do ${new Date(entitlement.expires_at).toLocaleDateString("pl-PL")}` : " · bez terminu wygaśnięcia"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {entitlement.entitlement_keys.map((key) => <Badge key={key} variant="outline">{key}</Badge>)}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Dostępne płatności i wsparcie</CardTitle>
            <CardDescription>Wybierz plan lub kanał wsparcia skonfigurowany przez administratora.</CardDescription>
          </CardHeader>
          <CardContent>
            {checkoutOptions.length === 0 ? (
              <EmptyState title="Brak aktywnych opcji płatności" description="Administrator nie skonfigurował jeszcze planów lub providerów." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {checkoutOptions.map(({ mapping, provider, plan }) => (
                  <div key={mapping.id} className="rounded-md border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{mapping.public_label || plan.name}</p>
                        <p className="text-sm text-muted-foreground">{plan.description || provider.name}</p>
                      </div>
                      <Badge variant="outline">{provider.name}</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {plan.entitlement_keys.map((key) => <Badge key={key} variant="secondary">{key}</Badge>)}
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">
                        {mapping.mode === "subscription" ? "Subskrypcja" : mapping.mode === "support" ? "Wsparcie" : "Jednorazowo"}
                        {mapping.min_amount ? ` · od ${money(mapping.min_amount, mapping.currency)}` : ""}
                      </p>
                      <CheckoutButton mapping={mapping} provider={provider} plan={plan} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historia płatności</CardTitle>
          <CardDescription>Ostatnie transakcje przypisane do Twojego konta.</CardDescription>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <EmptyState title="Brak płatności" description="Historia pojawi się po pierwszej transakcji." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Kwota</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{new Date(transaction.occurred_at).toLocaleString("pl-PL")}</TableCell>
                    <TableCell>{providersMap.get(transaction.provider_id)?.name ?? "Provider"}</TableCell>
                    <TableCell>{money(transaction.amount, transaction.currency)}</TableCell>
                    <TableCell><Badge variant={transaction.status === "succeeded" ? "default" : "outline"}>{statusLabel(transaction.status)}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
