import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, Plus, Pencil, Trash2, Search, Users, X } from 'lucide-react';
import { createNotification } from '@/lib/notifications';
import SortableTableHead, { useTableSort } from '@/components/admin/SortableTableHead';
import TablePagination from '@/components/admin/TablePagination';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';

type Group = { id: string; name: string; description: string | null; created_at: string; member_count: number };
type GroupMember = { user_id: string; first_name: string; last_name: string; email: string; avatar_url: string | null };

export default function AdminGroupsPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [editGroup, setEditGroup] = useState<Group | null>(null);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { sortField, sortDir, handleSort } = useTableSort('name', 'asc');

  const [membersOpen, setMembersOpen] = useState(false);
  const [membersGroup, setMembersGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);
  const [confirmRemoveUser, setConfirmRemoveUser] = useState<GroupMember | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<Group | null>(null);

  const handleRemoveMember = async (userId: string) => {
    if (!membersGroup) return;
    setRemovingUserId(userId);
    const { error } = await supabase
      .from('user_groups')
      .delete()
      .eq('group_id', membersGroup.id)
      .eq('user_id', userId);
    if (error) {
      toast.error('Nie udało się usunąć użytkownika z grupy');
    } else {
      toast.success('Użytkownik usunięty z grupy');
      await createNotification({ userId, title: 'Usunięto z grupy', message: `Zostałeś usunięty z grupy: ${membersGroup.name}.`, type: 'warning' });
      setMembers((prev) => prev.filter((m) => m.user_id !== userId));
      setGroups((prev) =>
        prev.map((g) => g.id === membersGroup.id ? { ...g, member_count: Math.max(0, g.member_count - 1) } : g)
      );
    }
    setRemovingUserId(null);
  };

  const fetchGroups = async () => {
    const { data } = await supabase.from('groups').select('*').order('name');
    if (data) {
      const { data: memberships } = await supabase.from('user_groups').select('group_id');
      const counts: Record<string, number> = {};
      memberships?.forEach((m) => { counts[m.group_id] = (counts[m.group_id] || 0) + 1; });
      setGroups(data.map((g) => ({ ...g, member_count: counts[g.id] || 0 })));
    }
    setLoading(false);
  };

  useEffect(() => { fetchGroups(); }, []);

  const filteredGroups = useMemo(() => {
    let result = groups.filter((g) =>
      !search ||
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.description?.toLowerCase().includes(search.toLowerCase())
    );

    if (sortField && sortDir) {
      result = [...result].sort((a, b) => {
        let valA: any, valB: any;
        switch (sortField) {
          case 'name': valA = a.name.toLowerCase(); valB = b.name.toLowerCase(); break;
          case 'description': valA = (a.description || '').toLowerCase(); valB = (b.description || '').toLowerCase(); break;
          case 'member_count': valA = a.member_count; valB = b.member_count; break;
          case 'created_at': valA = a.created_at; valB = b.created_at; break;
          default: return 0;
        }
        if (valA < valB) return sortDir === 'asc' ? -1 : 1;
        if (valA > valB) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [groups, search, sortField, sortDir]);

  const paginatedGroups = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredGroups.slice(start, start + pageSize);
  }, [filteredGroups, page, pageSize]);

  useEffect(() => { setPage(1); }, [search, sortField, sortDir]);

  const handleShowMembers = async (group: Group) => {
    setMembersGroup(group);
    setMembersOpen(true);
    setMembersLoading(true);
    setMembers([]);

    const { data: userGroups } = await supabase
      .from('user_groups')
      .select('user_id')
      .eq('group_id', group.id);

    if (!userGroups || userGroups.length === 0) {
      setMembersLoading(false);
      return;
    }

    const userIds = userGroups.map((ug) => ug.user_id);
    const { data: profiles } = await supabase
      .from('profiles')
      .select('user_id, first_name, last_name, avatar_url')
      .in('user_id', userIds);

    setMembers(
      (profiles || []).map((p) => ({
        user_id: p.user_id,
        first_name: p.first_name || '',
        last_name: p.last_name || '',
        email: '',
        avatar_url: p.avatar_url,
      }))
    );
    setMembersLoading(false);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error('Nazwa jest wymagana'); return; }
    setSaving(true);
    try {
      if (editGroup) {
        await supabase.from('groups').update({ name: form.name, description: form.description }).eq('id', editGroup.id);
        toast.success('Grupa zaktualizowana');
      } else {
        await supabase.from('groups').insert({ name: form.name, description: form.description });
        toast.success('Grupa utworzona');
      }
      setEditOpen(false);
      setEditGroup(null);
      setForm({ name: '', description: '' });
      fetchGroups();
    } catch (e: any) { toast.error(e.message); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('groups').delete().eq('id', id);
    if (error) toast.error(error.message);
    else { toast.success('Grupa usunięta'); fetchGroups(); }
  };

  if (loading) return <LoadingState title="Ładowanie grup" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grupy"
        description={`Zarządzanie grupami użytkowników (${groups.length})`}
        actions={
          <Button onClick={() => { setEditGroup(null); setForm({ name: '', description: '' }); setEditOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" /> Nowa grupa
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Szukaj grup..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <EmptyState title="Brak grup" description="Nie znaleziono żadnych grup użytkowników." />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead label="Nazwa" field="name" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                    <SortableTableHead label="Opis" field="description" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                    <SortableTableHead label="Członkowie" field="member_count" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                    <SortableTableHead label="Data utworzenia" field="created_at" currentField={sortField} currentDir={sortDir} onSort={handleSort} />
                    <TableHead className="w-24"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedGroups.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell className="font-medium">{g.name}</TableCell>
                      <TableCell className="text-muted-foreground">{g.description || '—'}</TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-muted-foreground hover:text-foreground"
                          onClick={() => handleShowMembers(g)}
                        >
                          <Users className="h-3.5 w-3.5" />
                          {g.member_count}
                        </Button>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{new Date(g.created_at).toLocaleDateString('pl-PL')}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => { setEditGroup(g); setForm({ name: g.name, description: g.description || '' }); setEditOpen(true); }}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteGroup(g)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TablePagination
                page={page}
                pageSize={pageSize}
                totalItems={filteredGroups.length}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Edit/Create Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editGroup ? 'Edytuj grupę' : 'Nowa grupa'}</DialogTitle>
            <DialogDescription>{editGroup ? 'Zmień dane grupy' : 'Utwórz nową grupę użytkowników'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Nazwa *</Label><Input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></div>
            <div className="space-y-2"><Label>Opis</Label><Input value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Anuluj</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {editGroup ? 'Zapisz' : 'Utwórz'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Members Dialog */}
      <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Członkowie grupy: {membersGroup?.name}
            </DialogTitle>
            <DialogDescription>
              {membersLoading ? 'Ładowanie...' : `Liczba członków: ${members.length}`}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[400px] overflow-y-auto">
            {membersLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : members.length === 0 ? (
              <EmptyState title="Brak członków" description="Ta grupa nie ma jeszcze żadnych członków." />
            ) : (
              <div className="space-y-2">
                {members.map((m) => (
                  <div key={m.user_id} className="flex items-center gap-3 rounded-md border p-3">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={m.avatar_url || undefined} alt="Avatar" />
                      <AvatarFallback className="text-xs">
                        {`${m.first_name?.[0] || ''}${m.last_name?.[0] || ''}`.toUpperCase() || '?'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">
                        {m.first_name || m.last_name ? `${m.first_name} ${m.last_name}`.trim() : 'Brak danych'}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      disabled={removingUserId === m.user_id}
                      onClick={() => setConfirmRemoveUser(m)}
                    >
                      {removingUserId === m.user_id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <X className="h-3.5 w-3.5 text-destructive" />}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMembersOpen(false)}>Zamknij</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm remove member */}
      <AlertDialog open={!!confirmRemoveUser} onOpenChange={(open) => { if (!open) setConfirmRemoveUser(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć użytkownika z grupy?</AlertDialogTitle>
            <AlertDialogDescription>
              Czy na pewno chcesz usunąć{' '}
              <span className="font-medium">
                {confirmRemoveUser?.first_name || confirmRemoveUser?.last_name
                  ? `${confirmRemoveUser.first_name} ${confirmRemoveUser.last_name}`.trim()
                  : 'tego użytkownika'}
              </span>{' '}
              z grupy <span className="font-medium">{membersGroup?.name}</span>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirmRemoveUser) handleRemoveMember(confirmRemoveUser.user_id);
                setConfirmRemoveUser(null);
              }}
            >
              Usuń
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm delete group */}
      <AlertDialog open={!!confirmDeleteGroup} onOpenChange={(open) => { if (!open) setConfirmDeleteGroup(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć grupę?</AlertDialogTitle>
            <AlertDialogDescription>
              Czy na pewno chcesz usunąć grupę <span className="font-medium">{confirmDeleteGroup?.name}</span>?
              {(confirmDeleteGroup?.member_count ?? 0) > 0 && (
                <> Grupa ma <span className="font-medium">{confirmDeleteGroup?.member_count}</span> członków — zostaną od niej odłączeni.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirmDeleteGroup) handleDelete(confirmDeleteGroup.id);
                setConfirmDeleteGroup(null);
              }}
            >
              Usuń
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
