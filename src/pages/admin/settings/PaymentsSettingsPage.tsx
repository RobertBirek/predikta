import { useEffect, useMemo, useState } from "react";
import { Coffee, CreditCard, Loader2, Plus, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { isSafePublicHttpsUrl } from "@/lib/urlValidation";
import {
  listPaymentEvents,
  listPaymentMappings,
  listPaymentPlans,
  listPaymentProviders,
  planById,
  providerById,
  savePaymentProvider,
  upsertPaymentMapping,
  upsertPaymentPlan,
  type PaymentEvent,
  type PaymentMapping,
  type PaymentPlan,
  type PaymentProvider,
} from "@/lib/paymentsApi";

type PlanForm = {
  id?: string;
  key: string;
  name: string;
  description: string;
  entitlementKeys: string;
  durationDays: string;
  isActive: boolean;
  sortOrder: string;
};

type MappingForm = {
  id?: string;
  providerId: string;
  planId: string;
  externalPriceId: string;
  externalLevelId: string;
  minAmount: string;
  currency: string;
  mode: "payment" | "subscription" | "support";
  publicLabel: string;
  checkoutEnabled: boolean;
};

const EMPTY_PLAN: PlanForm = {
  key: "",
  name: "",
  description: "",
  entitlementKeys: "",
  durationDays: "30",
  isActive: true,
  sortOrder: "100",
};

const EMPTY_MAPPING: MappingForm = {
  providerId: "",
  planId: "",
  externalPriceId: "",
  externalLevelId: "",
  minAmount: "",
  currency: "USD",
  mode: "payment",
  publicLabel: "",
  checkoutEnabled: true,
};

function splitKeys(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function numberOrNull(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function PaymentsSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [providers, setProviders] = useState<PaymentProvider[]>([]);
  const [plans, setPlans] = useState<PaymentPlan[]>([]);
  const [mappings, setMappings] = useState<PaymentMapping[]>([]);
  const [events, setEvents] = useState<PaymentEvent[]>([]);
  const [planForm, setPlanForm] = useState<PlanForm>(EMPTY_PLAN);
  const [mappingForm, setMappingForm] = useState<MappingForm>(EMPTY_MAPPING);

  async function load() {
    setLoading(true);
    try {
      const [providerRows, planRows, mappingRows] = await Promise.all([
        listPaymentProviders(),
        listPaymentPlans(true),
        listPaymentMappings(),
      ]);
      setProviders(providerRows);
      setPlans(planRows);
      setMappings(mappingRows);
      setMappingForm((current) => ({
        ...current,
        providerId: current.providerId || providerRows[0]?.id || "",
        planId: current.planId || planRows[0]?.id || "",
      }));
      try {
        setEvents(await listPaymentEvents());
      } catch {
        setEvents([]);
      }
    } catch (error) {
      notify.error(MSG.LOAD_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const providersMap = useMemo(() => providerById(providers), [providers]);
  const plansMap = useMemo(() => planById(plans), [plans]);

  async function handleProviderSave(provider: PaymentProvider) {
    if (provider.provider_type === "buymeacoffee") {
      const supportUrl = typeof provider.public_config.support_url === "string" ? provider.public_config.support_url.trim() : "";
      if (supportUrl && !isSafePublicHttpsUrl(supportUrl)) {
        notify.error("Publiczny URL wsparcia musi być poprawnym adresem https://.");
        return;
      }
    }
    setSaving(true);
    try {
      await savePaymentProvider(provider);
      notify.success(MSG.SAVED);
      await load();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handlePlanSave() {
    if (!planForm.key.trim() || !planForm.name.trim()) {
      notify.error("Uzupełnij klucz i nazwę planu");
      return;
    }
    setSaving(true);
    try {
      await upsertPaymentPlan({
        id: planForm.id,
        key: planForm.key.trim(),
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        entitlement_keys: splitKeys(planForm.entitlementKeys),
        duration_days: numberOrNull(planForm.durationDays),
        is_active: planForm.isActive,
        sort_order: numberOrNull(planForm.sortOrder) ?? 100,
      });
      notify.success(MSG.SAVED);
      setPlanForm(EMPTY_PLAN);
      await load();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleMappingSave() {
    if (!mappingForm.providerId || !mappingForm.planId) {
      notify.error("Wybierz providera i plan");
      return;
    }
    setSaving(true);
    try {
      await upsertPaymentMapping({
        id: mappingForm.id,
        provider_id: mappingForm.providerId,
        plan_id: mappingForm.planId,
        external_price_id: mappingForm.externalPriceId.trim() || null,
        external_level_id: mappingForm.externalLevelId.trim() || null,
        min_amount: numberOrNull(mappingForm.minAmount),
        currency: mappingForm.currency.trim().toUpperCase() || "USD",
        mode: mappingForm.mode,
        public_label: mappingForm.publicLabel.trim(),
        checkout_enabled: mappingForm.checkoutEnabled,
      });
      notify.success(MSG.SAVED);
      setMappingForm({
        ...EMPTY_MAPPING,
        providerId: providers[0]?.id || "",
        planId: plans[0]?.id || "",
      });
      await load();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState title="Ładowanie modułu płatności" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Płatności"
        description="Providerzy, plany, mapowania i eventy webhooków płatniczych."
      />

      <Tabs defaultValue="providers">
        <TabsList>
          <TabsTrigger value="providers">Providerzy</TabsTrigger>
          <TabsTrigger value="plans">Plany</TabsTrigger>
          <TabsTrigger value="mappings">Mapowania</TabsTrigger>
          <TabsTrigger value="events">Eventy</TabsTrigger>
        </TabsList>

        <TabsContent value="providers" className="space-y-4">
          {providers.map((provider) => (
            <Card key={provider.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {provider.provider_type === "buymeacoffee" ? <Coffee className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
                  {provider.name}
                </CardTitle>
                <CardDescription>
                  Sekrety providera są czytane z env/runtime. Frontend zapisuje tylko bezpieczną konfigurację publiczną.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <p className="text-sm font-medium">Provider aktywny</p>
                    <p className="text-xs text-muted-foreground">{provider.key}</p>
                  </div>
                  <Switch
                    checked={provider.is_enabled}
                    onCheckedChange={(checked) => {
                      setProviders((current) => current.map((row) => row.id === provider.id ? { ...row, is_enabled: checked } : row));
                    }}
                  />
                </div>
                {provider.provider_type === "buymeacoffee" && (
                  <div className="space-y-2">
                    <Label htmlFor={`support-url-${provider.id}`}>Publiczny URL wsparcia</Label>
                    <Input
                      id={`support-url-${provider.id}`}
                      value={typeof provider.public_config.support_url === "string" ? provider.public_config.support_url : ""}
                      onChange={(event) => {
                        const supportUrl = event.target.value;
                        setProviders((current) => current.map((row) => row.id === provider.id
                          ? { ...row, public_config: { ...row.public_config, support_url: supportUrl } }
                          : row));
                      }}
                      placeholder="https://www.buymeacoffee.com/twoj-profil"
                    />
                  </div>
                )}
                <Button onClick={() => handleProviderSave(provider)} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Zapisz providera
                </Button>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="plans" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{planForm.id ? "Edytuj plan" : "Nowy plan"}</CardTitle>
              <CardDescription>Entitlement keys odpowiadają kluczom funkcji lub modułów, np. `ai`, `premium_reports`.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Klucz</Label>
                <Input value={planForm.key} onChange={(e) => setPlanForm({ ...planForm, key: e.target.value })} placeholder="supporter" />
              </div>
              <div className="space-y-2">
                <Label>Nazwa</Label>
                <Input value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="Supporter" />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Opis</Label>
                <Input value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Entitlement keys</Label>
                <Input value={planForm.entitlementKeys} onChange={(e) => setPlanForm({ ...planForm, entitlementKeys: e.target.value })} placeholder="premium,ai" />
              </div>
              <div className="space-y-2">
                <Label>Czas ważności w dniach</Label>
                <Input value={planForm.durationDays} onChange={(e) => setPlanForm({ ...planForm, durationDays: e.target.value })} placeholder="30" />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm font-medium">Aktywny</span>
                <Switch checked={planForm.isActive} onCheckedChange={(isActive) => setPlanForm({ ...planForm, isActive })} />
              </div>
              <div className="space-y-2">
                <Label>Kolejność</Label>
                <Input value={planForm.sortOrder} onChange={(e) => setPlanForm({ ...planForm, sortOrder: e.target.value })} />
              </div>
              <div className="md:col-span-2 flex gap-2">
                <Button onClick={handlePlanSave} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                  Zapisz plan
                </Button>
                {planForm.id && <Button variant="outline" onClick={() => setPlanForm(EMPTY_PLAN)}>Anuluj edycję</Button>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Plany</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nazwa</TableHead>
                    <TableHead>Entitlementy</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plans.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell>
                        <div className="font-medium">{plan.name}</div>
                        <div className="text-xs text-muted-foreground">{plan.key}</div>
                      </TableCell>
                      <TableCell>{plan.entitlement_keys.join(", ") || "—"}</TableCell>
                      <TableCell><Badge variant={plan.is_active ? "default" : "outline"}>{plan.is_active ? "aktywny" : "wyłączony"}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => setPlanForm({
                          id: plan.id,
                          key: plan.key,
                          name: plan.name,
                          description: plan.description,
                          entitlementKeys: plan.entitlement_keys.join(","),
                          durationDays: plan.duration_days == null ? "" : String(plan.duration_days),
                          isActive: plan.is_active,
                          sortOrder: String(plan.sort_order),
                        })}>Edytuj</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mappings" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{mappingForm.id ? "Edytuj mapowanie" : "Nowe mapowanie"}</CardTitle>
              <CardDescription>Stripe wymaga `external_price_id`; Buy Me a Coffee może używać poziomu lub progu kwoty.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Provider</Label>
                <Select value={mappingForm.providerId} onValueChange={(providerId) => setMappingForm({ ...mappingForm, providerId })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{providers.map((provider) => <SelectItem key={provider.id} value={provider.id}>{provider.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Plan</Label>
                <Select value={mappingForm.planId} onValueChange={(planId) => setMappingForm({ ...mappingForm, planId })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{plans.map((plan) => <SelectItem key={plan.id} value={plan.id}>{plan.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Stripe Price ID</Label>
                <Input value={mappingForm.externalPriceId} onChange={(e) => setMappingForm({ ...mappingForm, externalPriceId: e.target.value })} placeholder="price_..." />
              </div>
              <div className="space-y-2">
                <Label>BMC level ID</Label>
                <Input value={mappingForm.externalLevelId} onChange={(e) => setMappingForm({ ...mappingForm, externalLevelId: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Minimalna kwota</Label>
                <Input value={mappingForm.minAmount} onChange={(e) => setMappingForm({ ...mappingForm, minAmount: e.target.value })} placeholder="5.00" />
              </div>
              <div className="space-y-2">
                <Label>Waluta</Label>
                <Input value={mappingForm.currency} onChange={(e) => setMappingForm({ ...mappingForm, currency: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Tryb</Label>
                <Select value={mappingForm.mode} onValueChange={(mode) => setMappingForm({ ...mappingForm, mode: mode as MappingForm["mode"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="payment">Jednorazowo</SelectItem>
                    <SelectItem value="subscription">Subskrypcja</SelectItem>
                    <SelectItem value="support">Wsparcie</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Etykieta publiczna</Label>
                <Input value={mappingForm.publicLabel} onChange={(e) => setMappingForm({ ...mappingForm, publicLabel: e.target.value })} />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm font-medium">Checkout aktywny</span>
                <Switch checked={mappingForm.checkoutEnabled} onCheckedChange={(checkoutEnabled) => setMappingForm({ ...mappingForm, checkoutEnabled })} />
              </div>
              <div className="md:col-span-2 flex gap-2">
                <Button onClick={handleMappingSave} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                  Zapisz mapowanie
                </Button>
                {mappingForm.id && <Button variant="outline" onClick={() => setMappingForm({ ...EMPTY_MAPPING, providerId: providers[0]?.id || "", planId: plans[0]?.id || "" })}>Anuluj edycję</Button>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Mapowania providerów</CardTitle>
            </CardHeader>
            <CardContent>
              {mappings.length === 0 ? <EmptyState title="Brak mapowań" /> : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Provider</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>External</TableHead>
                      <TableHead>Tryb</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {mappings.map((mapping) => (
                      <TableRow key={mapping.id}>
                        <TableCell>{providersMap.get(mapping.provider_id)?.name ?? "—"}</TableCell>
                        <TableCell>{plansMap.get(mapping.plan_id)?.name ?? "—"}</TableCell>
                        <TableCell className="font-mono text-xs">{mapping.external_price_id || mapping.external_level_id || `od ${mapping.min_amount ?? 0} ${mapping.currency}`}</TableCell>
                        <TableCell><Badge variant="outline">{mapping.mode}</Badge></TableCell>
                        <TableCell className="text-right">
                          <Button variant="outline" size="sm" onClick={() => setMappingForm({
                            id: mapping.id,
                            providerId: mapping.provider_id,
                            planId: mapping.plan_id,
                            externalPriceId: mapping.external_price_id ?? "",
                            externalLevelId: mapping.external_level_id ?? "",
                            minAmount: mapping.min_amount == null ? "" : String(mapping.min_amount),
                            currency: mapping.currency,
                            mode: mapping.mode,
                            publicLabel: mapping.public_label,
                            checkoutEnabled: mapping.checkout_enabled,
                          })}>Edytuj</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="events">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Eventy webhooków</CardTitle>
              <CardDescription>Ostatnie odebrane eventy Stripe i Buy Me a Coffee.</CardDescription>
            </CardHeader>
            <CardContent>
              {events.length === 0 ? <EmptyState title="Brak eventów" /> : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead>Typ</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((event) => (
                      <TableRow key={event.id}>
                        <TableCell>{new Date(event.created_at).toLocaleString("pl-PL")}</TableCell>
                        <TableCell>{event.provider_key}</TableCell>
                        <TableCell className="font-mono text-xs">{event.event_type}</TableCell>
                        <TableCell><Badge variant={event.status === "processed" ? "default" : "outline"}>{event.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
