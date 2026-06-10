import { useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { Plus, Trash2 } from 'lucide-react';
import { useBlogCategories, useCreateBlogCategory, useDeleteBlogCategory } from '@/features/landing/hooks/useBlog';
import { notify, confirmDeleteText } from '@/features/shared/helpers/messages';

export default function BlogCategoriesPage() {
  const { data: categories, isLoading } = useBlogCategories();
  const createMutation = useCreateBlogCategory();
  const deleteMutation = useDeleteBlogCategory();
  const [newName, setNewName] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const generateSlug = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const handleAdd = async () => {
    if (!newName.trim()) return;
    await createMutation.mutateAsync({
      name: newName.trim(),
      slug: generateSlug(newName),
    });
    setNewName('');
    notify.success('Kategoria dodana');
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    await deleteMutation.mutateAsync(deleteId);
    setDeleteId(null);
    notify.success('Kategoria usunięta');
  };

  return (
    <div>
      <PageHeader title="Kategorie bloga" description="Zarządzaj kategoriami wpisów" />

      <Card className="mb-6">
        <CardContent className="flex items-end gap-3 pt-6">
          <div className="flex-1">
            <Input
              placeholder="Nazwa nowej kategorii"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            />
          </div>
          <Button onClick={handleAdd} disabled={!newName.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Dodaj
          </Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <LoadingState title="Ładowanie kategorii" />
      ) : categories && categories.length > 0 ? (
        <div className="space-y-2">
          {categories.map((cat) => (
            <div key={cat.id} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">{cat.name}</p>
                <p className="text-xs text-muted-foreground">/{cat.slug}</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleteId(cat.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title="Brak kategorii" description="Dodaj pierwszą kategorię." />
      )}

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Potwierdź usunięcie</AlertDialogTitle>
            <AlertDialogDescription>{confirmDeleteText('tę kategorię')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              Usuń
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
