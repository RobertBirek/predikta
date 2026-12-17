import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DataTable } from "@/features/shared/table/DataTable";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { Plus, Pencil, Trash2, ExternalLink } from "lucide-react";
import { useBlogPosts, useDeleteBlogPost } from "@/features/landing/hooks/useBlog";
import { useBlogCategories } from "@/features/landing/hooks/useBlog";
import { notify, confirmDeleteText } from "@/features/shared/helpers/messages";
import type { BlogPostRow } from "@/features/landing/types";

export default function BlogListPage() {
  const navigate = useNavigate();
  const { data: posts, isLoading } = useBlogPosts();
  const { data: categories } = useBlogCategories();
  const deleteMutation = useDeleteBlogPost();
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const handleDelete = useCallback(async () => {
    if (!deleteId) return;
    await deleteMutation.mutateAsync(deleteId);
    setDeleteId(null);
    notify.success("Post usunięty");
  }, [deleteId, deleteMutation]);

  const columns = [
    {
      id: "title",
      header: "Tytuł",
      cell: (row: BlogPostRow) => (
        <div className="flex items-center gap-2">
          <span className="font-medium">{row.title}</span>
          {row.is_published && (
            <a
              aria-label={`Otwórz wpis ${row.title} w nowej karcie`}
              href={`/blog/${row.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      ),
    },
    {
      id: "slug",
      header: "Slug",
      cell: (row: BlogPostRow) => <code className="text-xs text-muted-foreground">{row.slug}</code>,
    },
    {
      id: "category",
      header: "Kategoria",
      cell: (row: BlogPostRow) => categoryMap.get(row.category_id ?? "") ?? "—",
    },
    {
      id: "status",
      header: "Status",
      cell: (row: BlogPostRow) => <StatusBadge status={row.is_published ? "active" : "inactive"} variant="account" />,
    },
    {
      id: "date",
      header: "Data",
      cell: (row: BlogPostRow) =>
        row.published_at
          ? new Date(row.published_at).toLocaleDateString("pl-PL")
          : new Date(row.created_at).toLocaleDateString("pl-PL"),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Blog"
        description="Zarządzaj wpisami blogowymi"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("categories")}>
              Kategorie
            </Button>
            <Button onClick={() => navigate("new")}>
              <Plus className="mr-2 h-4 w-4" /> Nowy wpis
            </Button>
          </div>
        }
      />

      <DataTable
        rows={posts ?? []}
        columns={columns}
        loading={isLoading}
        searchPlaceholder="Szukaj postów..."
        searchableText={(row) => `${row.title} ${row.slug}`}
        emptyTitle="Brak wpisów"
        emptyDescription="Dodaj pierwszy wpis blogowy."
        rowActions={(row) => (
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edytuj wpis ${row.title}`} onClick={() => navigate(row.id)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive"
              aria-label={`Usuń wpis ${row.title}`}
              onClick={() => setDeleteId(row.id)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      />

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Potwierdź usunięcie</AlertDialogTitle>
            <AlertDialogDescription>{confirmDeleteText("ten wpis")}</AlertDialogDescription>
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
