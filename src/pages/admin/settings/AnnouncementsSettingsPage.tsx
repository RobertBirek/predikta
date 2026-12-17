import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Trash2, Pencil, Megaphone } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { DataTable } from "@/features/shared/table/DataTable";
import { FormActions } from "@/features/shared/forms/FormActions";
import { requiredString } from "@/features/shared/forms/schemas";
import { notify, MSG, LABELS } from "@/features/shared/helpers/messages";

type AppRole = "super_admin" | "admin" | "user";
type Severity = "info" | "warning" | "critical";
type Audience = "all" | "role" | "group";

type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  severity: Severity;
  audience: Audience;
  target_roles: AppRole[];
  target_group_ids: string[];
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  updated_at: string;
};

type GroupOption = { id: string; name: string };

const ROLE_OPTIONS: { value: AppRole; label: string }[] = [
  { value: "super_admin", label: "Super admin" },
  { value: "admin", label: "Administrator" },
  { value: "user", label: "Użytkownik" },
];

const SEVERITY_LABELS: Record<Severity, string> = { info: "Informacja", warning: "Ostrzeżenie", critical: "Krytyczne" };
const AUDIENCE_LABELS: Record<Audience, string> = { all: "Wszyscy", role: "Wybrane role", group: "Wybrane grupy" };

const announcementSchema = z
  .object({
    title: requiredString("Tytuł"),
    body: z.string().optional().or(z.literal("")),
    severity: z.enum(["info", "warning", "critical"]),
    audience: z.enum(["all", "role", "group"]),
    target_roles: z.array(z.enum(["super_admin", "admin", "user"])),
    target_group_ids: z.array(z.string()),
    starts_at: z.string().optional().or(z.literal("")),
    ends_at: z.string().optional().or(z.literal("")),
    is_active: z.boolean(),
  })
  .refine((v) => v.audience !== "role" || v.target_roles.length > 0, {
    message: "Wybierz co najmniej jedną rolę",
    path: ["target_roles"],
  })
  .refine((v) => v.audience !== "group" || v.target_group_ids.length > 0, {
    message: "Wybierz co najmniej jedną grupę",
    path: ["target_group_ids"],
  });

type AnnouncementForm = z.infer<typeof announcementSchema>;

const EMPTY_FORM: AnnouncementForm = {
  title: "",
  body: "",
  severity: "info",
  audience: "all",
  target_roles: [],
  target_group_ids: [],
  starts_at: "",
  ends_at: "",
  is_active: true,
};

// ISO (UTC) <-> wartość dla <input type="datetime-local"> (czas lokalny bez strefy)
const isoToLocalInput = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};
const localInputToIso = (local: string): string | null => (local ? new Date(local).toISOString() : null);

export default function AnnouncementsSettingsPage() {
  const [rows, setRows] = useState<AnnouncementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const form = useForm<AnnouncementForm>({
    resolver: zodResolver(announcementSchema),
    defaultValues: EMPTY_FORM,
  });
  const audience = form.watch("audience");

  const { data: groups = [] } = useQuery<GroupOption[]>({
    queryKey: ["groups", "options"],
    queryFn: async () => {
      const { data, error } = await supabase.from("groups").select("id, name").order("name");
      if (error) throw error;
      return (data ?? []) as GroupOption[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase
      .from("announcements" as never)
      .select(
        "id, title, body, severity, audience, target_roles, target_group_ids, starts_at, ends_at, is_active, updated_at",
      )
      .order("created_at", { ascending: false })) as unknown as { data: AnnouncementRow[] | null };
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  const openCreate = () => {
    setEditId(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (row: AnnouncementRow) => {
    setEditId(row.id);
    form.reset({
      title: row.title,
      body: row.body ?? "",
      severity: row.severity,
      audience: row.audience,
      target_roles: row.target_roles ?? [],
      target_group_ids: row.target_group_ids ?? [],
      starts_at: isoToLocalInput(row.starts_at),
      ends_at: isoToLocalInput(row.ends_at),
      is_active: row.is_active,
    });
    setDialogOpen(true);
  };

  const handleSave = async (values: AnnouncementForm) => {
    const payload = {
      title: values.title,
      body: values.body ?? "",
      severity: values.severity,
      audience: values.audience,
      target_roles: values.audience === "role" ? values.target_roles : [],
      target_group_ids: values.audience === "group" ? values.target_group_ids : [],
      starts_at: localInputToIso(values.starts_at ?? ""),
      ends_at: localInputToIso(values.ends_at ?? ""),
      is_active: values.is_active,
    };

    try {
      if (editId) {
        const { error } = await supabase
          .from("announcements" as never)
          .update(payload as never)
          .eq("id", editId);
        if (error) throw error;
        notify.success(MSG.SAVED, "Ogłoszenie zaktualizowane");
      } else {
        const { data, error } = (await supabase
          .from("announcements" as never)
          .insert(payload as never)
          .select("id")
          .single()) as unknown as { data: { id: string } | null; error: unknown };
        if (error) throw error;
        notify.success(MSG.CREATED, "Ogłoszenie utworzone");
        // E-mail SMTP do odbiorców tylko dla aktywnych ogłoszeń krytycznych (best-effort)
        if (data?.id && values.severity === "critical" && values.is_active) {
          void supabase.functions.invoke("module-notify", {
            body: { event: "announcement_published", announcement_id: data.id },
          });
        }
      }
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
      return;
    }

    setDialogOpen(false);
    void fetchRows();
  };

  const handleToggle = async (row: AnnouncementRow, next: boolean) => {
    try {
      const { error } = await supabase
        .from("announcements" as never)
        .update({ is_active: next } as never)
        .eq("id", row.id);
      if (error) throw error;
      void fetchRows();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase
        .from("announcements" as never)
        .delete()
        .eq("id", id);
      if (error) throw error;
      notify.success(MSG.DELETED, "Ogłoszenie usunięte");
      void fetchRows();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : "Nieznany błąd");
    }
  };

  const deleteName = rows.find((r) => r.id === confirmDeleteId)?.title;

  const audienceSummary = (row: AnnouncementRow) => {
    if (row.audience === "all") return AUDIENCE_LABELS.all;
    if (row.audience === "role") return `${AUDIENCE_LABELS.role} (${row.target_roles?.length ?? 0})`;
    return `${AUDIENCE_LABELS.group} (${row.target_group_ids?.length ?? 0})`;
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="gap-4 space-y-0 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5" /> Ogłoszenia
            </CardTitle>
            <CardDescription>
              Publikuj komunikaty in-app (baner) dla wszystkich lub wybranych ról/grup, z oknem czasowym.
            </CardDescription>
          </div>
          <Button onClick={openCreate} size="sm">
            <Plus className="mr-2 h-4 w-4" /> Dodaj ogłoszenie
          </Button>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={rows}
            loading={loading}
            searchPlaceholder="Szukaj ogłoszeń..."
            searchableText={(r) => `${r.title} ${r.body}`}
            emptyTitle="Brak ogłoszeń"
            emptyDescription="Dodaj pierwsze ogłoszenie, aby wyświetlić baner użytkownikom."
            columns={[
              {
                id: "title",
                header: "Tytuł",
                sortable: true,
                accessor: (r) => r.title,
                className: "font-medium",
                cell: (r) => r.title,
              },
              {
                id: "severity",
                header: "Ważność",
                cell: (r) => <span className="text-sm">{SEVERITY_LABELS[r.severity]}</span>,
              },
              {
                id: "audience",
                header: "Odbiorcy",
                cell: (r) => <span className="text-sm text-muted-foreground">{audienceSummary(r)}</span>,
              },
              {
                id: "active",
                header: "Aktywne",
                cell: (r) => (
                  <div className="flex items-center gap-2">
                    <StatusBadge variant="webhook" status={r.is_active ? "active" : "inactive"} />
                    <Switch checked={r.is_active} onCheckedChange={(v) => handleToggle(r, v)} />
                  </div>
                ),
              },
            ]}
            rowActions={(r) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" onClick={() => openEdit(r)} title="Edytuj">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(r.id)} title="Usuń">
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
        title="Usunąć ogłoszenie?"
        description={`Ogłoszenie "${deleteName}" zostanie trwale usunięte i zniknie z banerów użytkowników. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń ogłoszenie"
        onConfirm={async () => {
          if (confirmDeleteId) await handleDelete(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? "Edytuj ogłoszenie" : "Nowe ogłoszenie"}</DialogTitle>
            <DialogDescription>Treść banera, poziom ważności, odbiorcy i opcjonalne okno czasowe.</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tytuł</FormLabel>
                    <FormControl>
                      <Input placeholder="np. Planowana przerwa techniczna" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="body"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Treść</FormLabel>
                    <FormControl>
                      <Textarea rows={3} placeholder="Szczegóły komunikatu" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="severity"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ważność</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(Object.keys(SEVERITY_LABELS) as Severity[]).map((s) => (
                            <SelectItem key={s} value={s}>
                              {SEVERITY_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="audience"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Odbiorcy</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
                            <SelectItem key={a} value={a}>
                              {AUDIENCE_LABELS[a]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {audience === "role" && (
                <FormField
                  control={form.control}
                  name="target_roles"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Role</FormLabel>
                      <div className="grid grid-cols-1 gap-2">
                        {ROLE_OPTIONS.map((role) => (
                          <label key={role.value} className="flex items-center gap-2 cursor-pointer text-sm">
                            <Checkbox
                              checked={field.value.includes(role.value)}
                              onCheckedChange={() =>
                                field.onChange(
                                  field.value.includes(role.value)
                                    ? field.value.filter((r) => r !== role.value)
                                    : [...field.value, role.value],
                                )
                              }
                            />
                            <span>{role.label}</span>
                          </label>
                        ))}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              {audience === "group" && (
                <FormField
                  control={form.control}
                  name="target_group_ids"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Grupy</FormLabel>
                      {groups.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-2">Brak grup do wyboru.</p>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 max-h-[160px] overflow-y-auto">
                          {groups.map((g) => (
                            <label key={g.id} className="flex items-center gap-2 cursor-pointer text-sm">
                              <Checkbox
                                checked={field.value.includes(g.id)}
                                onCheckedChange={() =>
                                  field.onChange(
                                    field.value.includes(g.id)
                                      ? field.value.filter((id) => id !== g.id)
                                      : [...field.value, g.id],
                                  )
                                }
                              />
                              <span>{g.name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <Separator />
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="starts_at"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Od (opcjonalnie)</FormLabel>
                      <FormControl>
                        <Input type="datetime-local" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ends_at"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Do (opcjonalnie)</FormLabel>
                      <FormControl>
                        <Input type="datetime-local" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="is_active"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2 space-y-0">
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} id="ann-active" />
                    </FormControl>
                    <FormLabel htmlFor="ann-active" className="!mt-0">
                      Aktywne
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
