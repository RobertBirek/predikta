import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Loader2, Plus, Pencil, Trash2, Users, X } from 'lucide-react';
import { createNotification } from '@/lib/notifications';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { DataTable } from '@/features/shared/table/DataTable';
import { FormActions } from '@/features/shared/forms/FormActions';
import { requiredString, optionalString } from '@/features/shared/forms/schemas';
import { notify, MSG, LABELS } from '@/features/shared/helpers/messages';
import { slugify } from '@/lib/slugify';

type Group = { id: string; slug: string; name: string; description: string | null; created_at: string; member_count: number };
type GroupMember = { user_id: string; first_name: string; last_name: string; email: string; avatar_url: string | null };

const groupSchema = z.object({
  name: requiredString('Nazwa'),
  description: optionalString,
});

type GroupForm = z.infer<typeof groupSchema>;

function memberName(m: Pick<GroupMember, 'first_name' | 'last_name'>) {
  const name = `${m.first_name} ${m.last_name}`.trim();
  return name || 'Brak danych';
}

export default function AdminGroupsPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [editGroup, setEditGroup] = useState<Group | null>(null);

  const [membersOpen, setMembersOpen] = useState(false);
  const [membersGroup, setMembersGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);
  const [confirmRemoveUser, setConfirmRemoveUser] = useState<GroupMember | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<Group | null>(null);

  const form = useForm<GroupForm>({
    resolver: zodResolver(groupSchema),
    defaultValues: { name: '', description: '' },
  });

  const handleRemoveMember = async (userId: string) => {
    if (!membersGroup) return;
    setRemovingUserId(userId);
    const { error } = await supabase
      .from('user_groups')
      .delete()
      .eq('group_id', membersGroup.id)
      .eq('user_id', userId);
    if (error) {
      notify.error('Nie udało się usunąć użytkownika z grupy', error.message);
    } else {
      notify.success(MSG.DELETED, 'Użytkownik usunięty z grupy');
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

  const openCreate = () => {
    setEditGroup(null);
    form.reset({ name: '', description: '' });
    setEditOpen(true);
  };

  const openEdit = (g: Group) => {
    setEditGroup(g);
    form.reset({ name: g.name, description: g.description || '' });
    setEditOpen(true);
  };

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

  const handleSave = async (values: GroupForm) => {
    try {
      const payload = { name: values.name.trim(), slug: slugify(values.name), description: values.description };
      if (editGroup) {
        await supabase.from('groups').update(payload).eq('id', editGroup.id);
        notify.success(MSG.SAVED, 'Grupa zaktualizowana');
      } else {
        await supabase.from('groups').insert(payload);
        notify.success(MSG.CREATED, 'Grupa utworzona');
      }
      setEditOpen(false);
      setEditGroup(null);
      form.reset({ name: '', description: '' });
      fetchGroups();
    } catch (e: unknown) { notify.error(MSG.SAVE_ERROR, e instanceof Error ? e.message : 'Unknown error'); }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('groups').delete().eq('id', id);
    if (error) notify.error(MSG.ACTION_ERROR, error.message);
    else { notify.success(MSG.DELETED, 'Grupa usunięta'); fetchGroups(); }
  };

  if (loading) return <LoadingState title="Ładowanie grup" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grupy"
        description={`Zarządzanie grupami użytkowników (${groups.length})`}
        actions={
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" /> Nowa grupa
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <DataTable
            rows={groups}
            searchPlaceholder="Szukaj grup..."
            searchableText={(g) => `${g.name} ${g.slug} ${g.description ?? ''}`}
            emptyTitle="Brak grup"
            emptyDescription="Nie znaleziono żadnych grup użytkowników."
            columns={[
              { id: 'name', header: 'Nazwa', sortable: true, accessor: (g) => g.name.toLowerCase(), className: 'font-medium', cell: (g) => g.name },
              { id: 'slug', header: 'Slug', sortable: true, accessor: (g) => g.slug.toLowerCase(), className: 'text-xs text-muted-foreground', cell: (g) => <code className="text-xs text-muted-foreground">{g.slug}</code> },
              { id: 'description', header: 'Opis', sortable: true, accessor: (g) => (g.description || '').toLowerCase(), className: 'text-muted-foreground', cell: (g) => g.description || '—' },
              {
                id: 'member_count', header: 'Członkowie', sortable: true, accessor: (g) => g.member_count,
                cell: (g) => (
                  <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-foreground" onClick={() => handleShowMembers(g)}>
                    <Users className="h-3.5 w-3.5" />
                    {g.member_count}
                  </Button>
                ),
              },
              { id: 'created_at', header: 'Data utworzenia', sortable: true, accessor: (g) => g.created_at, className: 'text-sm text-muted-foreground', cell: (g) => new Date(g.created_at).toLocaleDateString('pl-PL') },
            ]}
            rowActions={(g) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" onClick={() => openEdit(g)} aria-label="Edytuj grupę">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteGroup(g)} aria-label="Usuń grupę">
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      {/* Edit/Create Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editGroup ? 'Edytuj grupę' : 'Nowa grupa'}</DialogTitle>
            <DialogDescription>{editGroup ? 'Zmień dane grupy' : 'Utwórz nową grupę użytkowników'}</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Nazwa *</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Opis</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormActions
                onCancel={() => setEditOpen(false)}
                loading={form.formState.isSubmitting}
                submitLabel={editGroup ? LABELS.save : LABELS.create}
              />
            </form>
          </Form>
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
                      <p className="text-sm font-medium truncate">{memberName(m)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      disabled={removingUserId === m.user_id}
                      onClick={() => setConfirmRemoveUser(m)}
                      aria-label="Usuń z grupy"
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
            <Button variant="outline" onClick={() => setMembersOpen(false)}>{LABELS.close}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm remove member */}
      <ConfirmDialog
        open={!!confirmRemoveUser}
        onOpenChange={(open) => { if (!open) setConfirmRemoveUser(null); }}
        title="Usunąć użytkownika z grupy?"
        description={
          confirmRemoveUser
            ? `Czy na pewno chcesz usunąć: ${memberName(confirmRemoveUser)} z grupy ${membersGroup?.name ?? ''}?`
            : ''
        }
        confirmLabel={LABELS.remove}
        onConfirm={() => {
          if (confirmRemoveUser) handleRemoveMember(confirmRemoveUser.user_id);
          setConfirmRemoveUser(null);
        }}
      />

      {/* Confirm delete group */}
      <ConfirmDialog
        open={!!confirmDeleteGroup}
        onOpenChange={(open) => { if (!open) setConfirmDeleteGroup(null); }}
        title="Usunąć grupę?"
        description={
          confirmDeleteGroup
            ? `Czy na pewno chcesz usunąć grupę ${confirmDeleteGroup.name}?` +
              ((confirmDeleteGroup.member_count ?? 0) > 0
                ? ` Grupa ma ${confirmDeleteGroup.member_count} członków — zostaną od niej odłączeni.`
                : '')
            : ''
        }
        confirmLabel={LABELS.delete}
        onConfirm={() => {
          if (confirmDeleteGroup) handleDelete(confirmDeleteGroup.id);
          setConfirmDeleteGroup(null);
        }}
      />
    </div>
  );
}
