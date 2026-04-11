import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminUsersApi, type AdminUser, type BulkUserOperationParams } from '@/lib/adminUsersApi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Plus, Search, UserPlus, MoreHorizontal, Shield, Trash2, Power, KeyRound, FolderOpen, RotateCcw, CheckSquare, Eye } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { supabase } from '@/integrations/supabase/client';
import SortableTableHead, { useTableSort } from '@/components/admin/SortableTableHead';
import TablePagination from '@/components/admin/TablePagination';
import { auditSafe } from '@/features/shared/helpers/audit';
import type { AuditAction } from '@/lib/auditLog';
import { exportUsersToCsv } from '@/lib/csvExport';
import { notifySafe } from '@/features/shared/helpers/notifications';
import { Download } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { PageHeader } from '@/features/shared/ui/PageHeader';

type Group = { id: string; name: string };
type SortableValue = string | number | null;

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Wystąpił nieznany błąd';

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { sortField, sortDir, handleSort } = useTableSort('created_at', 'desc');

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resetPwOpen, setResetPwOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AdminUser | null>(null);

  // Forms
  const [createForm, setCreateForm] = useState({ email: '', password: '', first_name: '', last_name: '', role: 'user' });
  const [inviteEmail, setInviteEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('user');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    if (paginatedUsers.length > 0 && paginatedUsers.every((u) => selectedIds.has(u.id))) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedUsers.forEach((u) => next.delete(u.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedUsers.forEach((u) => next.add(u.id));
        return next;
      });
    }
  };

  const runBulkOperation = async (
    operation: BulkUserOperationParams['operation'],
    successLabel: string,
    auditAction: AuditAction,
    operationParams: Omit<Partial<BulkUserOperationParams>, 'operation' | 'user_ids'> = {},
    auditDetails?: Record<string, unknown>,
  ) => {
    if (selectedIds.size === 0) {
      toast.error('Najpierw wybierz użytkowników');
      return;
    }

    setActionLoading(true);
    try {
      const selectedUserIds = Array.from(selectedIds);
      const { success_count, failure_count, successful_ids } = await adminUsersApi.bulkUserOperation({
        operation,
        user_ids: selectedUserIds,
        ...operationParams,
      });

      for (const id of successful_ids) {
        await auditSafe(auditAction, {
          entityType: 'user',
          entityId: id,
          details: { bulk: true, ...auditDetails },
        });
      }

      if (success_count > 0) {
        toast.success(`${successLabel} ${success_count} użytkowników`);
        setSelectedIds(new Set());
        fetchUsers();
      }

      if (failure_count > 0) {
        toast.error(`Nie udało się zaktualizować ${failure_count} użytkowników`);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error));
    } finally {
      setActionLoading(false);
    }
  };

  const bulkActivate = async () =>
    runBulkOperation('activate', 'Aktywowano', 'user.bulk_activated');
  const bulkDeactivate = async () =>
    runBulkOperation('deactivate', 'Dezaktywowano', 'user.bulk_deactivated');
  const bulkSuspend = async () =>
    runBulkOperation('suspend', 'Zawieszono', 'user.bulk_deactivated');

  const [bulkRoleOpen, setBulkRoleOpen] = useState(false);
  const [bulkRole, setBulkRole] = useState('user');
  const [bulkGroupsOpen, setBulkGroupsOpen] = useState(false);
  const [bulkGroupIds, setBulkGroupIds] = useState<string[]>([]);

  const bulkChangeRole = async () => {
    await runBulkOperation(
      'update_role',
      'Zmieniono rolę',
      'user.bulk_role_changed',
      { role: bulkRole },
      { new_role: bulkRole },
    );
    setBulkRoleOpen(false);
  };

  const bulkAssignGroups = async () => {
    await runBulkOperation(
      'assign_groups',
      'Przypisano grupy',
      'user.bulk_groups_changed',
      { group_ids: bulkGroupIds },
      { group_ids: bulkGroupIds },
    );
    setBulkGroupsOpen(false);
  };

  const fetchUsers = async () => {
    try {
      const data = await adminUsersApi.listUsers();
      setUsers(data.users);
    } catch (error: unknown) {
      toast.error('Błąd ładowania użytkowników', { description: getErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  const fetchGroups = async () => {
    const { data } = await supabase.from('groups').select('id, name');
    if (data) setGroups(data);
  };

  useEffect(() => { fetchUsers(); fetchGroups(); }, []);

  const filteredUsers = useMemo(() => {
    let result = users.filter((u) => {
      const matchesSearch = !search ||
        u.email?.toLowerCase().includes(search.toLowerCase()) ||
        u.profile?.first_name?.toLowerCase().includes(search.toLowerCase()) ||
        u.profile?.last_name?.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === 'all' ||
        (statusFilter === 'active' && u.profile?.account_status === 'active' && !u.profile?.deleted_at) ||
        (statusFilter === 'inactive' && u.profile?.account_status === 'inactive' && !u.profile?.deleted_at) ||
        (statusFilter === 'deleted' && u.profile?.deleted_at) ||
        (statusFilter === 'suspended' && u.profile?.account_status === 'suspended' && !u.profile?.deleted_at);
      return matchesSearch && matchesStatus;
    });

    if (sortField && sortDir) {
      result = [...result].sort((a, b) => {
        let valA: SortableValue = null;
        let valB: SortableValue = null;
        switch (sortField) {
          case 'name':
            valA = `${a.profile?.first_name || ''} ${a.profile?.last_name || ''}`.trim().toLowerCase();
            valB = `${b.profile?.first_name || ''} ${b.profile?.last_name || ''}`.trim().toLowerCase();
            break;
          case 'email':
            valA = a.email?.toLowerCase() || '';
            valB = b.email?.toLowerCase() || '';
            break;
          case 'status':
            valA = a.profile?.account_status || '';
            valB = b.profile?.account_status || '';
            break;
          case 'created_at':
            valA = a.created_at;
            valB = b.created_at;
            break;
          case 'groups':
            valA = a.groups.map(g => g.name).join(', ').toLowerCase();
            valB = b.groups.map(g => g.name).join(', ').toLowerCase();
            break;
          default:
            return 0;
        }
        if (valA === valB) return 0;
        if (valA === null) return sortDir === 'asc' ? -1 : 1;
        if (valB === null) return sortDir === 'asc' ? 1 : -1;
        if (valA < valB) return sortDir === 'asc' ? -1 : 1;
        if (valA > valB) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [users, search, statusFilter, sortField, sortDir]);

  const paginatedUsers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, page, pageSize]);

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [search, statusFilter, sortField, sortDir]);

  const handleCreate = async () => {
    if (!createForm.email || !createForm.password) { toast.error('Email i hasło są wymagane'); return; }
    if (createForm.password.length < 6) { toast.error('Hasło musi mieć min. 6 znaków'); return; }
    setActionLoading(true);
    try {
      const result = await adminUsersApi.createUser(createForm);
      await auditSafe('user.created', { entityType: 'user', entityId: result?.user?.id, details: { email: createForm.email, role: createForm.role } });
      toast.success('Użytkownik utworzony');
      setCreateOpen(false);
      setCreateForm({ email: '', password: '', first_name: '', last_name: '', role: 'user' });
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleInvite = async () => {
    if (!inviteEmail) { toast.error('Email jest wymagany'); return; }
    setActionLoading(true);
    try {
      await adminUsersApi.inviteUser(inviteEmail);
      await auditSafe('user.invited', { entityType: 'user', details: { email: inviteEmail } });
      toast.success('Zaproszenie wysłane');
      setInviteOpen(false);
      setInviteEmail('');
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleToggleStatus = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      if (user.profile?.account_status === 'active') {
        await adminUsersApi.deactivateUser(user.id);
        await auditSafe('user.deactivated', { entityType: 'user', entityId: user.id, details: { email: user.email } });
        await notifySafe({ userId: user.id, title: 'Konto dezaktywowane', message: 'Twoje konto zostało dezaktywowane przez administratora.', type: 'warning' });
        toast.success('Konto dezaktywowane');
      } else {
        await adminUsersApi.activateUser(user.id);
        await auditSafe('user.activated', { entityType: 'user', entityId: user.id, details: { email: user.email } });
        await notifySafe({ userId: user.id, title: 'Konto aktywowane', message: 'Twoje konto zostało ponownie aktywowane.', type: 'success' });
        toast.success('Konto aktywowane');
      }
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleSoftDelete = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      await adminUsersApi.softDeleteUser(user.id);
      await auditSafe('user.soft_deleted', { entityType: 'user', entityId: user.id, details: { email: user.email } });
      toast.success('Użytkownik usunięty (soft delete)');
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleRestore = async (user: AdminUser) => {
    setActionLoading(true);
    try {
      await adminUsersApi.restoreUser(user.id);
      await auditSafe('user.restored', { entityType: 'user', entityId: user.id, details: { email: user.email } });
      toast.success('Użytkownik przywrócony');
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleResetPassword = async () => {
    if (!selectedUser || newPassword.length < 6) { toast.error('Hasło musi mieć min. 6 znaków'); return; }
    setActionLoading(true);
    try {
      await adminUsersApi.resetUserPassword(selectedUser.id, newPassword);
      await auditSafe('user.password_reset', { entityType: 'user', entityId: selectedUser.id, details: { email: selectedUser.email } });
      toast.success('Hasło zresetowane');
      setResetPwOpen(false);
      setNewPassword('');
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleChangeRole = async () => {
    if (!selectedUser) return;
    setActionLoading(true);
    try {
      await adminUsersApi.updateUserRole(selectedUser.id, newRole);
      await auditSafe('user.role_changed', { entityType: 'user', entityId: selectedUser.id, details: { email: selectedUser.email, new_role: newRole, old_roles: selectedUser.roles } });
      await notifySafe({ userId: selectedUser.id, title: 'Zmiana roli', message: `Twoja rola została zmieniona na: ${newRole}.`, type: 'info', link: '/profile' });
      toast.success('Rola zmieniona');
      setRoleOpen(false);
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const handleAssignGroups = async () => {
    if (!selectedUser) return;
    setActionLoading(true);
    try {
      await adminUsersApi.assignGroups(selectedUser.id, selectedGroupIds);
      await auditSafe('user.groups_changed', { entityType: 'user', entityId: selectedUser.id, details: { email: selectedUser.email, group_ids: selectedGroupIds } });
      const groupNames = groups.filter(g => selectedGroupIds.includes(g.id)).map(g => g.name).join(', ');
      await notifySafe({ userId: selectedUser.id, title: 'Zmiana grup', message: groupNames ? `Przypisano Cię do grup: ${groupNames}.` : 'Usunięto Cię ze wszystkich grup.', type: 'info' });
      toast.success('Grupy przypisane');
      setGroupsOpen(false);
      fetchUsers();
    } catch (error: unknown) { toast.error(getErrorMessage(error)); }
    setActionLoading(false);
  };

  const getStatusBadge = (user: AdminUser) => {
    const status = user.profile?.deleted_at ? 'deleted' : (user.profile?.account_status ?? 'inactive');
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
            <Button onClick={() => exportUsersToCsv(filteredUsers)} variant="outline" size="sm">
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
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Szukaj po email, imieniu, nazwisku..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Wszyscy</SelectItem>
                <SelectItem value="active">Aktywni</SelectItem>
                <SelectItem value="inactive">Nieaktywni</SelectItem>
                <SelectItem value="suspended">Zawieszeni</SelectItem>
                <SelectItem value="deleted">Usunięci</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {/* Bulk actions toolbar */}
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2 mb-4 p-3 rounded-lg bg-muted border">
              <CheckSquare className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">{selectedIds.size} zaznaczonych</span>
              <div className="flex gap-1 ml-auto">
                <Button size="sm" variant="outline" onClick={bulkActivate} disabled={actionLoading}>Aktywuj</Button>
                <Button size="sm" variant="outline" onClick={bulkDeactivate} disabled={actionLoading}>Dezaktywuj</Button>
                <Button size="sm" variant="outline" onClick={bulkSuspend} disabled={actionLoading}>Zawieś</Button>
                <Button size="sm" variant="outline" onClick={() => { setBulkRole('user'); setBulkRoleOpen(true); }} disabled={actionLoading}>Zmień rolę</Button>
                <Button size="sm" variant="outline" onClick={() => { setBulkGroupIds([]); setBulkGroupsOpen(true); }} disabled={actionLoading}>Przypisz grupy</Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>Odznacz</Button>
              </div>
            </div>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={paginatedUsers.length > 0 && paginatedUsers.every((u) => selectedIds.has(u.id))}
                    onCheckedChange={toggleAllOnPage}
                  />
                </TableHead>
                <SortableTableHead label="Użytkownik" field="name" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                <SortableTableHead label="Email" field="email" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                <TableHead>Role</TableHead>
                <SortableTableHead label="Status" field="status" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                <SortableTableHead label="Grupy" field="groups" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                <SortableTableHead label="Rejestracja" field="created_at" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedUsers.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Brak użytkowników</TableCell></TableRow>
              ) : paginatedUsers.map((user) => (
                <TableRow key={user.id} className={selectedIds.has(user.id) ? 'bg-muted/50' : ''}>
                  <TableCell>
                    <Checkbox checked={selectedIds.has(user.id)} onCheckedChange={() => toggleSelected(user.id)} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={user.profile?.avatar_url || undefined} alt="Avatar" />
                        <AvatarFallback className="text-xs">
                          {`${user.profile?.first_name?.[0] || ''}${user.profile?.last_name?.[0] || ''}`.toUpperCase() || '?'}
                        </AvatarFallback>
                      </Avatar>
                      <span className="font-medium">{user.profile?.first_name} {user.profile?.last_name}</span>
                    </div>
                  </TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {user.roles.map((r) => <Badge key={r} variant="secondary" className="text-xs">{r}</Badge>)}
                    </div>
                  </TableCell>
                  <TableCell>{getStatusBadge(user)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {user.groups.length === 0
                        ? <span className="text-xs text-muted-foreground">—</span>
                        : user.groups.map((g) => <Badge key={g.id} variant="outline" className="text-xs">{g.name}</Badge>)}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {new Date(user.created_at).toLocaleDateString('pl-PL')}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => navigate(`/admin/users/${user.id}`)}>
                          <Eye className="mr-2 h-4 w-4" /> Szczegóły
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => { setSelectedUser(user); setNewRole(user.roles[0] || 'user'); setRoleOpen(true); }}>
                          <Shield className="mr-2 h-4 w-4" /> Zmień rolę
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setSelectedUser(user); setSelectedGroupIds(user.groups.map(g => g.id)); setGroupsOpen(true); }}>
                          <FolderOpen className="mr-2 h-4 w-4" /> Przypisz grupy
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setSelectedUser(user); setResetPwOpen(true); }}>
                          <KeyRound className="mr-2 h-4 w-4" /> Resetuj hasło
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => handleToggleStatus(user)}>
                          <Power className="mr-2 h-4 w-4" />
                          {user.profile?.account_status === 'active' ? 'Dezaktywuj' : 'Aktywuj'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={async () => {
                          try {
                            await adminUsersApi.suspendUser(user.id);
                            await auditSafe('user.deactivated', { entityType: 'user', entityId: user.id, details: { email: user.email, status: 'suspended' } });
                            toast.success('Konto zawieszone');
                            fetchUsers();
                          } catch (error: unknown) {
                            toast.error(getErrorMessage(error));
                          }
                        }}>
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
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination
            page={page}
            pageSize={pageSize}
            totalItems={filteredUsers.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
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
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Imię</Label><Input value={createForm.first_name} onChange={(e) => setCreateForm(f => ({ ...f, first_name: e.target.value }))} /></div>
              <div className="space-y-2"><Label>Nazwisko</Label><Input value={createForm.last_name} onChange={(e) => setCreateForm(f => ({ ...f, last_name: e.target.value }))} /></div>
            </div>
            <div className="space-y-2"><Label>Email *</Label><Input type="email" value={createForm.email} onChange={(e) => setCreateForm(f => ({ ...f, email: e.target.value }))} /></div>
            <div className="space-y-2"><Label>Hasło *</Label><Input type="password" value={createForm.password} onChange={(e) => setCreateForm(f => ({ ...f, password: e.target.value }))} placeholder="Min. 6 znaków" /></div>
            <div className="space-y-2">
              <Label>Rola</Label>
              <Select value={createForm.role} onValueChange={(v) => setCreateForm(f => ({ ...f, role: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">User</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Anuluj</Button>
            <Button onClick={handleCreate} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Utwórz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite User Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zaproś użytkownika</DialogTitle>
            <DialogDescription>Wyślij zaproszenie na email</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label>Email</Label><Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Anuluj</Button>
            <Button onClick={handleInvite} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Wyślij zaproszenie
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetPwOpen} onOpenChange={setResetPwOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resetuj hasło</DialogTitle>
            <DialogDescription>{selectedUser?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label>Nowe hasło</Label><Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min. 6 znaków" /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetPwOpen(false)}>Anuluj</Button>
            <Button onClick={handleResetPassword} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Resetuj
            </Button>
          </DialogFooter>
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
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleOpen(false)}>Anuluj</Button>
            <Button onClick={handleChangeRole} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zapisz
            </Button>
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
            ) : groups.map((g) => (
              <label key={g.id} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedGroupIds.includes(g.id)}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedGroupIds(ids => [...ids, g.id]);
                    else setSelectedGroupIds(ids => ids.filter(id => id !== g.id));
                  }}
                  className="rounded"
                />
                <span className="text-sm">{g.name}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGroupsOpen(false)}>Anuluj</Button>
            <Button onClick={handleAssignGroups} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zapisz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDeleteUser}
        onOpenChange={(open) => { if (!open) setConfirmDeleteUser(null); }}
        title="Usunąć użytkownika?"
        description={`Czy na pewno chcesz usunąć użytkownika ${confirmDeleteUser?.email ?? ''}? Operacja jest odwracalna (soft delete).`}
        confirmLabel="Usuń"
        onConfirm={() => {
          if (confirmDeleteUser) handleSoftDelete(confirmDeleteUser);
          setConfirmDeleteUser(null);
        }}
      />

      {/* Bulk Change Role Dialog */}
      <Dialog open={bulkRoleOpen} onOpenChange={setBulkRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zmień rolę ({selectedIds.size} użytkowników)</DialogTitle>
            <DialogDescription>Wybierz nową rolę dla zaznaczonych użytkowników</DialogDescription>
          </DialogHeader>
          <Select value={bulkRole} onValueChange={setBulkRole}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkRoleOpen(false)}>Anuluj</Button>
            <Button onClick={bulkChangeRole} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zastosuj
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Assign Groups Dialog */}
      <Dialog open={bulkGroupsOpen} onOpenChange={setBulkGroupsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Przypisz grupy ({selectedIds.size} użytkowników)</DialogTitle>
            <DialogDescription>Wybierz grupy do przypisania</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Brak grup</p>
            ) : groups.map((g) => (
              <label key={g.id} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkGroupIds.includes(g.id)}
                  onChange={(e) => {
                    if (e.target.checked) setBulkGroupIds(ids => [...ids, g.id]);
                    else setBulkGroupIds(ids => ids.filter(id => id !== g.id));
                  }}
                  className="rounded"
                />
                <span className="text-sm">{g.name}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkGroupsOpen(false)}>Anuluj</Button>
            <Button onClick={bulkAssignGroups} disabled={actionLoading}>
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zastosuj
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
