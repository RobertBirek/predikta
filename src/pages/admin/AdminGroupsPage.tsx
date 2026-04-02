import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Loader2, Plus, Pencil, Trash2, Search } from 'lucide-react';
import SortableTableHead, { useTableSort } from '@/components/admin/SortableTableHead';
import TablePagination from '@/components/admin/TablePagination';

type Group = { id: string; name: string; description: string | null; created_at: string; member_count: number };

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
          case 'name':
            valA = a.name.toLowerCase();
            valB = b.name.toLowerCase();
            break;
          case 'description':
            valA = (a.description || '').toLowerCase();
            valB = (b.description || '').toLowerCase();
            break;
          case 'member_count':
            valA = a.member_count;
            valB = b.member_count;
            break;
          case 'created_at':
            valA = a.created_at;
            valB = b.created_at;
            break;
          default:
            return 0;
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

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Grupy</h1>
          <p className="text-muted-foreground mt-1">Zarządzanie grupami użytkowników ({groups.length})</p>
        </div>
        <Button onClick={() => { setEditGroup(null); setForm({ name: '', description: '' }); setEditOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Nowa grupa
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Szukaj grup..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
          </div>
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
              {paginatedGroups.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Brak grup</TableCell></TableRow>
              ) : paginatedGroups.map((g) => (
                <TableRow key={g.id}>
                  <TableCell className="font-medium">{g.name}</TableCell>
                  <TableCell className="text-muted-foreground">{g.description}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{g.member_count}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{new Date(g.created_at).toLocaleDateString('pl-PL')}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => { setEditGroup(g); setForm({ name: g.name, description: g.description || '' }); setEditOpen(true); }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(g.id)}>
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
        </CardContent>
      </Card>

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
    </div>
  );
}
