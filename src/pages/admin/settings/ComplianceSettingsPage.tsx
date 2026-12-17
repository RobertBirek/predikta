import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Pencil, ShieldCheck, UserX } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from "@/components/ui/form";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { DataTable } from "@/features/shared/table/DataTable";
import { FormActions } from "@/features/shared/forms/FormActions";
import { requiredString } from "@/features/shared/forms/schemas";
import { notify, MSG, LABELS } from "@/features/shared/helpers/messages";
import { useHasPermission } from "@/hooks/useHasPermission";
import { useUserRole } from "@/hooks/useUserRole";

type ConsentTypeRow = {
  id: string;
  key: string;
  name: string;
  description: string;
  required: boolean;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
};

type DataRequestType = "export" | "erasure";
type DataRequestStatus = "pending" | "processing" | "completed" | "rejected";

type DataRequestRow = {
  id: string;
  user_id: string;
  type: DataRequestType;
  status: DataRequestStatus;
  notes: string;
  requested_at: string;
  completed_at: string | null;
  handled_by: string | null;
};

const REQUEST_TYPE_LABEL: Record<DataRequestType, string> = {
  export: "Eksport danych",
  erasure: "Usunięcie danych",
};

const REQUEST_STATUS: Record<
  DataRequestStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  pending: { label: "Oczekuje", variant: "outline" },
  processing: { label: "W realizacji", variant: "secondary" },
  completed: { label: "Zrealizowany", variant: "default" },
  rejected: { label: "Odrzucony", variant: "destructive" },
};

const consentSchema = z.object({
  key: requiredString("Klucz").regex(/^[a-z0-9_.-]+$/, "Dozwolone: małe litery, cyfry, . _ -"),
  name: requiredString("Nazwa"),
  description: z.string().optional().or(z.literal("")),
  required: z.boolean(),
  is_active: z.boolean(),
  sort_order: z.number().int().min(0),
});

type ConsentForm = z.infer<typeof consentSchema>;

const EMPTY_FORM: ConsentForm = {
  key: "",
  name: "",
  description: "",
  required: false,
  is_active: true,
  sort_order: 0,
};

const shortId = (id: string) => `${id.slice(0, 8)}…`;
const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString("pl-PL") : "—");

export default function ComplianceSettingsPage() {
  const { allowed: canManage } = useHasPermission("compliance.manage");
  const { isSuperAdmin } = useUserRole();
  const [erasing, setErasing] = useState(false);

  const [consentTypes, setConsentTypes] = useState<ConsentTypeRow[]>([]);
  const [requests, setRequests] = useState<DataRequestRow[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [loadingRequests, setLoadingRequests] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmAnonId, setConfirmAnonId] = useState<string | null>(null);

  const form = useForm<ConsentForm>({
    resolver: zodResolver(consentSchema),
    defaultValues: EMPTY_FORM,
  });

  const fetchConsentTypes = useCallback(async () => {
    setLoadingTypes(true);
    const { data } = (await supabase
      .from("consent_types" as never)
      .select("id, key, name, description, required, is_active, sort_order, updated_at")
      .order("sort_order", { ascending: true })
      .order("key", { ascending: true })) as unknown as { data: ConsentTypeRow[] | null };
    setConsentTypes(data ?? []);
    setLoadingTypes(false);
  }, []);

  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true);
    const { data } = (await supabase
      .from("data_requests" as never)
      .select("id, user_id, type, status, notes, requested_at, completed_at, handled_by")
      .order("requested_at", { ascending: false })) as unknown as { data: DataRequestRow[] | null };
    setRequests(data ?? []);
    setLoadingRequests(false);
  }, []);

  useEffect(() => {
    void fetchConsentTypes();
    void fetchRequests();
  }, [fetchConsentTypes, fetchRequests]);

  const openCreate = () => {
    setEditId(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (row: ConsentTypeRow) => {
    setEditId(row.id);
    form.reset({
      key: row.key,
      name: row.name,
      description: row.description ?? "",
      required: row.required,
      is_active: row.is_active,
      sort_order: row.sort_order,
    });
    setDialogOpen(true);
  };

  const handleSave = async (values: ConsentForm) => {
    const payload = {
      key: values.key,
      name: values.name,
      description: values.description ?? "",
      required: values.required,
      is_active: values.is_active,
      sort_order: values.sort_order,
    };
    try {
      if (editId) {
        const { error } = await supabase
          .from("consent_types" as never)
          .update(payload as never)
          .eq("id", editId);
        if (error) throw error;
        notify.success(MSG.SAVED, "Typ zgody zaktualizowany");
      } else {
        const { error } = await supabase.from("consent_types" as never).insert(payload as never);
        if (error) throw error;
        notify.success(MSG.CREATED, "Typ zgody utworzony");
      }
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
      return;
    }
    setDialogOpen(false);
    void fetchConsentTypes();
  };

  const handleToggleActive = async (row: ConsentTypeRow, next: boolean) => {
    try {
      const { error } = await supabase
        .from("consent_types" as never)
        .update({ is_active: next } as never)
        .eq("id", row.id);
      if (error) throw error;
      void fetchConsentTypes();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const handleDeleteType = async (id: string) => {
    try {
      const { error } = await supabase
        .from("consent_types" as never)
        .delete()
        .eq("id", id);
      if (error) throw error;
      notify.success(MSG.DELETED, "Typ zgody usunięty");
      void fetchConsentTypes();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const handleRequestStatus = async (row: DataRequestRow, status: DataRequestStatus) => {
    try {
      const { error } = await supabase.rpc(
        "set_data_request_status" as never,
        { _id: row.id, _status: status } as never,
      );
      if (error) throw error;
      notify.success(MSG.SAVED, "Status wniosku zaktualizowany");
      // E-mail SMTP do składającego wniosek (best-effort; adresat ustalany serwerowo)
      void supabase.functions.invoke("module-notify", {
        body: { event: "data_request_status", request_id: row.id },
      });
      void fetchRequests();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const handleErasure = async (requestId: string) => {
    setErasing(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("Sesja wygasła.");
      const response = await fetch("/api/auth/erase-account", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, confirm: true }),
      });
      const result = await response.json();
      if (!response.ok || result.erased !== true) throw new Error(result.error ?? "Nie potwierdzono usunięcia konta.");
      notify.success(MSG.SAVED, "Konto i dane użytkownika zostały usunięte");
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    } finally {
      setErasing(false);
      void fetchRequests();
    }
  };

  const deleteTypeName = consentTypes.find((c) => c.id === confirmDeleteId)?.name;
  const anonRequest = requests.find((r) => r.id === confirmAnonId);

  return (
    <div className="space-y-6">
      <Tabs defaultValue="types">
        <TabsList>
          <TabsTrigger value="types">Typy zgód</TabsTrigger>
          <TabsTrigger value="requests">Wnioski RODO</TabsTrigger>
        </TabsList>

        {/* === Typy zgód === */}
        <TabsContent value="types" className="mt-4">
          <Card>
            <CardHeader className="gap-4 space-y-0 md:flex-row md:items-center md:justify-between">
              <div className="space-y-2">
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5" /> Typy zgód
                </CardTitle>
                <CardDescription>
                  Katalog zgód prezentowanych użytkownikom (np. marketing, analityka). Zgody wymagane muszą zostać
                  udzielone.
                </CardDescription>
              </div>
              {canManage && (
                <Button onClick={openCreate} size="sm">
                  <Plus className="mr-2 h-4 w-4" /> Dodaj typ zgody
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <DataTable
                rows={consentTypes}
                loading={loadingTypes}
                searchPlaceholder="Szukaj typów zgód..."
                searchableText={(c) => `${c.key} ${c.name}`}
                emptyTitle="Brak typów zgód"
                emptyDescription="Dodaj pierwszy typ zgody, aby zbierać i dokumentować zgody użytkowników."
                columns={[
                  {
                    id: "name",
                    header: "Nazwa",
                    sortable: true,
                    accessor: (c) => c.name,
                    className: "font-medium",
                    cell: (c) => c.name,
                  },
                  { id: "key", header: "Klucz", cell: (c) => <code className="text-xs">{c.key}</code> },
                  {
                    id: "required",
                    header: "Wymagana",
                    cell: (c) =>
                      c.required ? (
                        <Badge variant="secondary">Wymagana</Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground">Opcjonalna</span>
                      ),
                  },
                  {
                    id: "active",
                    header: "Aktywna",
                    cell: (c) => (
                      <div className="flex items-center gap-2">
                        <StatusBadge variant="webhook" status={c.is_active ? "active" : "inactive"} />
                        {canManage && (
                          <Switch checked={c.is_active} onCheckedChange={(v) => handleToggleActive(c, v)} />
                        )}
                      </div>
                    ),
                  },
                ]}
                rowActions={
                  canManage
                    ? (c) => (
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEdit(c)} title="Edytuj">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(c.id)} title="Usuń">
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      )
                    : undefined
                }
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* === Wnioski RODO === */}
        <TabsContent value="requests" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Wnioski RODO</CardTitle>
              <CardDescription>
                Zmiany statusu i usunięcia kont są rejestrowane w dzienniku audytu. Po usunięciu konta jego wnioski
                znikają z listy.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                rows={requests}
                loading={loadingRequests}
                searchPlaceholder="Szukaj wniosków..."
                searchableText={(r) => `${r.user_id} ${r.type} ${r.status}`}
                emptyTitle="Brak wniosków"
                emptyDescription="Gdy użytkownik złoży wniosek o eksport lub usunięcie danych, pojawi się tutaj."
                columns={[
                  {
                    id: "user",
                    header: "Użytkownik",
                    cell: (r) => (
                      <code className="text-xs" title={r.user_id}>
                        {shortId(r.user_id)}
                      </code>
                    ),
                  },
                  { id: "type", header: "Typ", cell: (r) => REQUEST_TYPE_LABEL[r.type] },
                  {
                    id: "status",
                    header: "Status",
                    cell: (r) => (
                      <Badge variant={REQUEST_STATUS[r.status].variant}>{REQUEST_STATUS[r.status].label}</Badge>
                    ),
                  },
                  {
                    id: "requested",
                    header: "Złożono",
                    sortable: true,
                    accessor: (r) => r.requested_at,
                    cell: (r) => <span className="text-sm text-muted-foreground">{formatTime(r.requested_at)}</span>,
                  },
                ]}
                rowActions={
                  canManage
                    ? (r) => (
                        <div className="flex justify-end items-center gap-2">
                          <Select
                            disabled={erasing || (r.type === "erasure" && r.status !== "pending")}
                            value={r.status}
                            onValueChange={(v) => handleRequestStatus(r, v as DataRequestStatus)}
                          >
                            <SelectTrigger className="h-8 w-[150px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(Object.keys(REQUEST_STATUS) as DataRequestStatus[]).map((s) => (
                                <SelectItem
                                  key={s}
                                  value={s}
                                  disabled={r.type === "erasure" && (s === "completed" || s === "processing")}
                                >
                                  {REQUEST_STATUS[s].label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {isSuperAdmin && r.type === "erasure" && ["pending", "processing"].includes(r.status) && (
                            <Button
                              disabled={erasing}
                              variant="ghost"
                              size="icon"
                              onClick={() => setConfirmAnonId(r.id)}
                              title="Usuń konto i dane użytkownika"
                            >
                              <UserX className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                        </div>
                      )
                    : undefined
                }
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
        title="Usunąć typ zgody?"
        description={`Typ zgody "${deleteTypeName}" oraz powiązane zgody użytkowników zostaną trwale usunięte. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń typ zgody"
        onConfirm={async () => {
          if (confirmDeleteId) await handleDeleteType(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      <ConfirmDialog
        open={!!confirmAnonId}
        onOpenChange={(open) => {
          if (!open) setConfirmAnonId(null);
        }}
        title="Trwale usunąć konto użytkownika?"
        description={`Konto ${anonRequest?.user_id} i jego prywatne dane zostaną usunięte. Awatary są usuwane jako pierwsze, nawet jeśli kolejny krok się nie powiedzie. Operacji nie można cofnąć. Zapisy audytu i rozliczeń podlegają retencji.`}
        confirmLabel="Usuń konto i dane"
        loading={erasing}
        onConfirm={async () => {
          if (anonRequest) await handleErasure(anonRequest.id);
          setConfirmAnonId(null);
        }}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? "Edytuj typ zgody" : "Nowy typ zgody"}</DialogTitle>
            <DialogDescription>
              Zgody wymagane muszą zostać udzielone przez użytkownika (np. regulamin). Opcjonalne można odrzucić (np.
              marketing).
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField
                control={form.control}
                name="key"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Klucz</FormLabel>
                    <FormControl>
                      <Input placeholder="np. marketing_email" {...field} disabled={!!editId} />
                    </FormControl>
                    <FormDescription>Identyfikator zgody. Niezmienny po utworzeniu.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nazwa</FormLabel>
                    <FormControl>
                      <Input placeholder="np. Komunikacja marketingowa" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Opis (opcjonalny)</FormLabel>
                    <FormControl>
                      <Textarea rows={2} placeholder="Treść zgody prezentowana użytkownikowi" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sort_order"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kolejność</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        {...field}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="required"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2 space-y-0">
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} id="ct-required" />
                    </FormControl>
                    <FormLabel htmlFor="ct-required" className="!mt-0">
                      Zgoda wymagana
                    </FormLabel>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="is_active"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2 space-y-0">
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} id="ct-active" />
                    </FormControl>
                    <FormLabel htmlFor="ct-active" className="!mt-0">
                      Aktywna
                    </FormLabel>
                  </FormItem>
                )}
              />
              <FormActions
                onCancel={() => setDialogOpen(false)}
                loading={form.formState.isSubmitting}
                submitLabel={editId ? LABELS.save : LABELS.create}
              />
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
