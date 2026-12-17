import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { adminUsersApi, type AdminUser, type BulkUserOperationParams } from "@/lib/adminUsersApi";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Plus,
  UserPlus,
  MoreHorizontal,
  Shield,
  Trash2,
  Power,
  KeyRound,
  FolderOpen,
  RotateCcw,
  Eye,
  Download,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { exportUsersToCsv } from "@/lib/csvExport";
import { notifySafe } from "@/features/shared/helpers/notifications";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { PasswordInput } from "@/components/PasswordInput";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { DataTable } from "@/features/shared/table/DataTable";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { FormActions } from "@/features/shared/forms/FormActions";
import { emailSchema, strongPasswordSchema } from "@/features/shared/forms/schemas";
import { notify, MSG, LABELS } from "@/features/shared/helpers/messages";

type Group = { id: string; name: string };

const getErrorMessage = (error: unknown): string => (error instanceof Error ? error.message : "Wystąpił nieznany błąd");

const roleEnum = z.enum(["user", "admin", "super_admin"]);

const createSchema = z.object({
  first_name: z.string().optional().or(z.literal("")),
  last_name: z.string().optional().or(z.literal("")),
  email: emailSchema,
  password: strongPasswordSchema,
  role: roleEnum,
});
type CreateForm = z.infer<typeof createSchema>;

const inviteSchema = z.object({ email: emailSchema });
type InviteForm = z.infer<typeof inviteSchema>;

const resetSchema = z.object({ password: strongPasswordSchema });
type ResetForm = z.infer<typeof resetSchema>;

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resetPwOpen, setResetPwOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AdminUser | null>(null);

  // Single-action selections
  const [newRole, setNewRole] = useState("user");
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [actionLoading, setActionLoading] = useState(false);

  // Bulk
  const [selectionResetToken, setSelectionResetToken] = useState(0);
  const [bulkTargetIds, setBulkTargetIds] = useState<string[]>([]);
  const [bulkRoleOpen, setBulkRoleOpen] = useState(false);
  const [bulkRole, setBulkRole] = useState("user");
  const [bulkGroupsOpen, setBulkGroupsOpen] = useState(false);
  const [bulkGroupIds, setBulkGroupIds] = useState<string[]>([]);

  const createForm = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { first_name: "", last_name: "", email: "", password: "", role: "user" },
  });
  const inviteForm = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: { email: "" } });
  const resetForm = useForm<ResetForm>({ resolver: zodResolver(resetSchema), defaultValues: { password: "" } });

  const runBulkOperation = async (
    userIds: string[],
    operation: BulkUserOperationParams["operation"],
    successLabel: string,
    operationParams: Omit<Partial<BulkUserOperationParams>, "operation" | "user_ids"> = {},
  ) => {
    if (userIds.length === 0) {
      notify.error("Najpierw wybierz użytkowników");
      return;
    }

    setActionLoading(true);
    try {
      const {
        success_count,
        failure_count,
        successful_ids: _successful_ids,
      } = await adminUsersApi.bulkUserOperation({
        operation,
        user_ids: userIds,
        ...operationParams,
      });

      if (success_count > 0) {
        notify.success(`${successLabel} ${success_count} użytkowników`);
        setSelectionResetToken((t) => t + 1);
        fetchUsers();
      }
      if (failure_count > 0) {
        notify.error(`Nie udało się zaktualizować ${failure_count} użytkowników`);
      }
    } catch (error: unknown) {
      notify.error(getErrorMessage(error));
    } finally {
      setActionLoading(false);
    }
  };

  const bulkChangeRole = async () => {
    await runBulkOperation(bulkTargetIds, "update_role", "Zmieniono rolę", { role: bulkRole });
    setBulkRoleOpen(false);
  };

  const bulkAssignGroups = async () => {
    await runBulkOperation(bulkTargetIds, "assign_groups", "Przypisano grupy", { group_ids: bulkGroupIds });
    setBulkGroupsOpen(false);
  };

  const fetchUsers = async () => {
    try {
      const data = await adminUsersApi.listUsers();
      setUsers(data.users);
    } catch (error: unknown) {
      notify.error("Błąd ładowania użytkowników", getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const fetchGroups = async () => {
    const { data } = await supabase.from("groups").select("id, name");
    if (data) setGroups(data);
  };

  useEffect(() => {
    fetchUsers();
    fetchGroups();
  }, []);

  const statusFiltered = users.filter(
    (u) =>
      statusFilter === "all" ||
      (statusFilter === "active" && u.profile?.account_status === "active" && !u.profile?.deleted_at) ||
      (statusFilter === "inactive" && u.profile?.account_status === "inactive" && !u.profile?.deleted_at) ||
      (statusFilter === "deleted" && u.profile?.deleted_at) ||
      (statusFilter === "suspended" && u.profile?.account_status === "suspended" && !u.profile?.deleted_at),
  );

  const handleCreate = async (values: CreateForm) => {
    try {
      await adminUsersApi.createUser({
        ...values,
        first_name: values.first_name ?? "",
        last_name: values.last_name ?? "",
      });
      notify.success(MSG.CREATED, "Użytkownik utworzony");
      setCreateOpen(false);
      createForm.reset({ first_name: "", last_name: "", email: "", password: "", role: "user" });
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
  };

  const handleInvite = async (values: InviteForm) => {
    try {
      await adminUsersApi.inviteUser(values.email);
      notify.success(MSG.SENT, "Zaproszenie wysłane");
      setInviteOpen(false);
      inviteForm.reset({ email: "" });
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
  };

  const handleToggleStatus = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      if (user.profile?.account_status === "active") {
        await adminUsersApi.deactivateUser(user.id);
        await notifySafe({
          userId: user.id,
          title: "Konto dezaktywowane",
          message: "Twoje konto zostało dezaktywowane przez administratora.",
          type: "warning",
        });
        void supabase.functions.invoke("module-notify", {
          body: { event: "account_status", user_id: user.id, status: "inactive" },
        });
        notify.success(MSG.DEACTIVATED, "Konto dezaktywowane");
      } else {
        await adminUsersApi.activateUser(user.id);
        await notifySafe({
          userId: user.id,
          title: "Konto aktywowane",
          message: "Twoje konto zostało ponownie aktywowane.",
          type: "success",
        });
        void supabase.functions.invoke("module-notify", {
          body: { event: "account_status", user_id: user.id, status: "active" },
        });
        notify.success(MSG.ACTIVATED, "Konto aktywowane");
      }
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
    setActionLoading(false);
  };

  const handleSoftDelete = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      await adminUsersApi.softDeleteUser(user.id);
      notify.success(MSG.DELETED, "Użytkownik usunięty (soft delete)");
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
    setActionLoading(false);
  };

  const handleRestore = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      await adminUsersApi.restoreUser(user.id);
      notify.success(MSG.UPDATED, "Użytkownik przywrócony");
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
    setActionLoading(false);
  };

  const handleResetPassword = async (values: ResetForm) => {
    if (!selectedUser) return;
    try {
      await adminUsersApi.resetUserPassword(selectedUser.id, values.password);
      notify.success(MSG.UPDATED, "Hasło zresetowane");
      setResetPwOpen(false);
      resetForm.reset({ password: "" });
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
  };

  const handleChangeRole = async () => {
    if (!selectedUser) return;
    setActionLoading(true);
    try {
      await adminUsersApi.updateUserRole(selectedUser.id, newRole);
      await notifySafe({
        userId: selectedUser.id,
        title: "Zmiana roli",
        message: `Twoja rola została zmieniona na: ${newRole}.`,
        type: "info",
        link: "/profile",
      });
      notify.success(MSG.UPDATED, "Rola zmieniona");
      setRoleOpen(false);
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
    setActionLoading(false);
  };

  const handleAssignGroups = async () => {
    if (!selectedUser) return;
    setActionLoading(true);
    try {
      await adminUsersApi.assignGroups(selectedUser.id, selectedGroupIds);
      const groupNames = groups
        .filter((g) => selectedGroupIds.includes(g.id))
        .map((g) => g.name)
        .join(", ");
      await notifySafe({
        userId: selectedUser.id,
        title: "Zmiana grup",
        message: groupNames ? `Przypisano Cię do grup: ${groupNames}.` : "Usunięto Cię ze wszystkich grup.",
        type: "info",
      });
      notify.success(MSG.UPDATED, "Grupy przypisane");
      setGroupsOpen(false);
      fetchUsers();
    } catch (error: unknown) {
      notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
    }
    setActionLoading(false);
  };

  const getStatusBadge = (user: AdminUser) => {
    const status = user.profile?.deleted_at ? "deleted" : (user.profile?.account_status ?? "inactive");
    return <StatusBadge variant="account" status={status} />;
  };

  if (loading) {
    return <LoadingState title="Ładowanie użytkowników" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Użytkownicy"
        description={`Zarządzanie kontami użytkowników (${users.length})`}
        actions={
          <>
            <Button onClick={() => exportUsersToCsv(statusFiltered)} variant="outline" size="sm">
              <Download className="mr-2 h-4 w-4" /> CSV
            </Button>
            <Button onClick={() => setInviteOpen(true)} variant="outline">
              <UserPlus className="mr-2 h-4 w-4" /> Zaproś
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Utwórz
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader />
        <CardContent>
          <DataTable
            rows={statusFiltered}
            selectionResetToken={selectionResetToken}
            searchPlaceholder="Szukaj po email, imieniu, nazwisku..."
            searchableText={(u) => `${u.email ?? ""} ${u.profile?.first_name ?? ""} ${u.profile?.last_name ?? ""}`}
            emptyTitle="Brak użytkowników"
            emptyDescription="Brak wyników dla wybranych filtrów."
            filters={
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger aria-label="Status konta" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Wszyscy</SelectItem>
                  <SelectItem value="active">Aktywni</SelectItem>
                  <SelectItem value="inactive">Nieaktywni</SelectItem>
                  <SelectItem value="suspended">Zawieszeni</SelectItem>
                  <SelectItem value="deleted">Usunięci</SelectItem>
                </SelectContent>
              </Select>
            }
            bulkActions={[
              {
                id: "activate",
                label: "Aktywuj",
                onClick: (rows) =>
                  runBulkOperation(
                    rows.map((r) => r.id),
                    "activate",
                    "Aktywowano",
                  ),
              },
              {
                id: "deactivate",
                label: "Dezaktywuj",
                onClick: (rows) =>
                  runBulkOperation(
                    rows.map((r) => r.id),
                    "deactivate",
                    "Dezaktywowano",
                  ),
              },
              {
                id: "suspend",
                label: "Zawieś",
                onClick: (rows) =>
                  runBulkOperation(
                    rows.map((r) => r.id),
                    "suspend",
                    "Zawieszono",
                  ),
              },
              {
                id: "role",
                label: "Zmień rolę",
                onClick: (rows) => {
                  setBulkTargetIds(rows.map((r) => r.id));
                  setBulkRole("user");
                  setBulkRoleOpen(true);
                },
              },
              {
                id: "groups",
                label: "Przypisz grupy",
                onClick: (rows) => {
                  setBulkTargetIds(rows.map((r) => r.id));
                  setBulkGroupIds([]);
                  setBulkGroupsOpen(true);
                },
              },
            ]}
            columns={[
              {
                id: "name",
                header: "Użytkownik",
                sortable: true,
                accessor: (u) => `${u.profile?.first_name || ""} ${u.profile?.last_name || ""}`.trim().toLowerCase(),
                cell: (user) => (
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={user.profile?.avatar_url || undefined} alt="Avatar" />
                      <AvatarFallback className="text-xs">
                        {`${user.profile?.first_name?.[0] || ""}${user.profile?.last_name?.[0] || ""}`.toUpperCase() ||
                          "?"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-medium">
                      {user.profile?.first_name} {user.profile?.last_name}
                    </span>
                  </div>
                ),
              },
              {
                id: "email",
                header: "Email",
                sortable: true,
                accessor: (u) => u.email?.toLowerCase() || "",
                cell: (u) => u.email,
              },
              {
                id: "roles",
                header: "Role",
                cell: (user) => (
                  <div className="flex gap-1 flex-wrap">
                    {user.roles.map((r) => (
                      <Badge key={r} variant="secondary" className="text-xs">
                        {r}
                      </Badge>
                    ))}
                  </div>
                ),
              },
              {
                id: "status",
                header: "Status",
                sortable: true,
                accessor: (u) => u.profile?.account_status || "",
                cell: (user) => getStatusBadge(user),
              },
              {
                id: "groups",
                header: "Grupy",
                sortable: true,
                accessor: (u) =>
                  u.groups
                    .map((g) => g.name)
                    .join(", ")
                    .toLowerCase(),
                cell: (user) => (
                  <div className="flex gap-1 flex-wrap">
                    {user.groups.length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      user.groups.map((g) => (
                        <Badge key={g.id} variant="outline" className="text-xs">
                          {g.name}
                        </Badge>
                      ))
                    )}
                  </div>
                ),
              },
              {
                id: "created_at",
                header: "Rejestracja",
                sortable: true,
                accessor: (u) => u.created_at,
                className: "text-sm text-muted-foreground",
                cell: (user) => new Date(user.created_at).toLocaleDateString("pl-PL"),
              },
            ]}
            rowActions={(user) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => navigate(`/admin/users/${user.id}`)}>
                    <Eye className="mr-2 h-4 w-4" /> Szczegóły
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(user);
                      setNewRole(user.roles[0] || "user");
                      setRoleOpen(true);
                    }}
                  >
                    <Shield className="mr-2 h-4 w-4" /> Zmień rolę
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(user);
                      setSelectedGroupIds(user.groups.map((g) => g.id));
                      setGroupsOpen(true);
                    }}
                  >
                    <FolderOpen className="mr-2 h-4 w-4" /> Przypisz grupy
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(user);
                      resetForm.reset({ password: "" });
                      setResetPwOpen(true);
                    }}
                  >
                    <KeyRound className="mr-2 h-4 w-4" /> Resetuj hasło
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => handleToggleStatus(user)}>
                    <Power className="mr-2 h-4 w-4" />
                    {user.profile?.account_status === "active" ? "Dezaktywuj" : "Aktywuj"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={async () => {
                      try {
                        await adminUsersApi.suspendUser(user.id);
                        notify.success(MSG.UPDATED, "Konto zawieszone");
                        fetchUsers();
                      } catch (error: unknown) {
                        notify.error(MSG.ACTION_ERROR, getErrorMessage(error));
                      }
                    }}
                  >
                    <Power className="mr-2 h-4 w-4" /> Zawieś
                  </DropdownMenuItem>
                  {user.profile?.deleted_at ? (
                    <DropdownMenuItem onClick={() => handleRestore(user)}>
                      <RotateCcw className="mr-2 h-4 w-4" /> Przywróć
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onClick={() => setConfirmDeleteUser(user)} className="text-destructive">
                      <Trash2 className="mr-2 h-4 w-4" /> Usuń
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          />
        </CardContent>
      </Card>

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Utwórz użytkownika</DialogTitle>
            <DialogDescription>Wprowadź dane nowego użytkownika</DialogDescription>
          </DialogHeader>
          <Form {...createForm}>
            <form onSubmit={createForm.handleSubmit(handleCreate)} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={createForm.control}
                  name="first_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Imię</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={createForm.control}
                  name="last_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nazwisko</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={createForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email *</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={createForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Hasło *</FormLabel>
                    <FormControl>
                      <PasswordInput placeholder="Min. 8 znaków" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={createForm.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Rola</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="user">User</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="super_admin">Super Admin</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormActions
                onCancel={() => setCreateOpen(false)}
                loading={createForm.formState.isSubmitting}
                submitLabel={LABELS.create}
              />
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Invite User Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zaproś użytkownika</DialogTitle>
            <DialogDescription>Wyślij zaproszenie na email</DialogDescription>
          </DialogHeader>
          <Form {...inviteForm}>
            <form onSubmit={inviteForm.handleSubmit(handleInvite)} noValidate className="space-y-4">
              <FormField
                control={inviteForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormActions
                onCancel={() => setInviteOpen(false)}
                loading={inviteForm.formState.isSubmitting}
                submitLabel="Wyślij zaproszenie"
              />
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetPwOpen} onOpenChange={setResetPwOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resetuj hasło</DialogTitle>
            <DialogDescription>{selectedUser?.email}</DialogDescription>
          </DialogHeader>
          <Form {...resetForm}>
            <form onSubmit={resetForm.handleSubmit(handleResetPassword)} noValidate className="space-y-4">
              <FormField
                control={resetForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nowe hasło</FormLabel>
                    <FormControl>
                      <PasswordInput placeholder="Min. 8 znaków" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormActions
                onCancel={() => setResetPwOpen(false)}
                loading={resetForm.formState.isSubmitting}
                submitLabel="Resetuj"
              />
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Change Role Dialog */}
      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zmień rolę</DialogTitle>
            <DialogDescription>{selectedUser?.email}</DialogDescription>
          </DialogHeader>
          <Select value={newRole} onValueChange={setNewRole}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
            </SelectContent>
          </Select>
          <DialogFooter>
            <FormActions
              submitType="button"
              onSubmit={handleChangeRole}
              onCancel={() => setRoleOpen(false)}
              loading={actionLoading}
              submitLabel={LABELS.save}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Groups Dialog */}
      <Dialog open={groupsOpen} onOpenChange={setGroupsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Przypisz grupy</DialogTitle>
            <DialogDescription>{selectedUser?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Brak grup do przypisania</p>
            ) : (
              groups.map((g) => (
                <label key={g.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedGroupIds.includes(g.id)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedGroupIds((ids) => [...ids, g.id]);
                      else setSelectedGroupIds((ids) => ids.filter((id) => id !== g.id));
                    }}
                    className="rounded"
                  />
                  <span className="text-sm">{g.name}</span>
                </label>
              ))
            )}
          </div>
          <DialogFooter>
            <FormActions
              submitType="button"
              onSubmit={handleAssignGroups}
              onCancel={() => setGroupsOpen(false)}
              loading={actionLoading}
              submitLabel={LABELS.save}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDeleteUser}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteUser(null);
        }}
        title="Usunąć użytkownika?"
        description={`Czy na pewno chcesz usunąć użytkownika ${confirmDeleteUser?.email ?? ""}? Operacja jest odwracalna (soft delete).`}
        confirmLabel={LABELS.delete}
        onConfirm={() => {
          if (confirmDeleteUser) handleSoftDelete(confirmDeleteUser);
          setConfirmDeleteUser(null);
        }}
      />

      {/* Bulk Change Role Dialog */}
      <Dialog open={bulkRoleOpen} onOpenChange={setBulkRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zmień rolę ({bulkTargetIds.length} użytkowników)</DialogTitle>
            <DialogDescription>Wybierz nową rolę dla zaznaczonych użytkowników</DialogDescription>
          </DialogHeader>
          <Select value={bulkRole} onValueChange={setBulkRole}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
            </SelectContent>
          </Select>
          <DialogFooter>
            <FormActions
              submitType="button"
              onSubmit={bulkChangeRole}
              onCancel={() => setBulkRoleOpen(false)}
              loading={actionLoading}
              submitLabel="Zastosuj"
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Assign Groups Dialog */}
      <Dialog open={bulkGroupsOpen} onOpenChange={setBulkGroupsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Przypisz grupy ({bulkTargetIds.length} użytkowników)</DialogTitle>
            <DialogDescription>Wybierz grupy do przypisania</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Brak grup</p>
            ) : (
              groups.map((g) => (
                <label key={g.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkGroupIds.includes(g.id)}
                    onChange={(e) => {
                      if (e.target.checked) setBulkGroupIds((ids) => [...ids, g.id]);
                      else setBulkGroupIds((ids) => ids.filter((id) => id !== g.id));
                    }}
                    className="rounded"
                  />
                  <span className="text-sm">{g.name}</span>
                </label>
              ))
            )}
          </div>
          <DialogFooter>
            <FormActions
              submitType="button"
              onSubmit={bulkAssignGroups}
              onCancel={() => setBulkGroupsOpen(false)}
              loading={actionLoading}
              submitLabel="Zastosuj"
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
