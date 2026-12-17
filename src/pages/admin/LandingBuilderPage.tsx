import { useState, useCallback } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { WandSparkles, Plus, ExternalLink } from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import SectionCard from "@/features/landing/components/SectionCard";
import SectionEditorSheet from "@/features/landing/components/SectionEditorSheet";
import AddSectionDialog from "@/features/landing/components/AddSectionDialog";
import PromptGeneratorSheet from "@/features/landing/components/PromptGeneratorSheet";
import ApplyTemplateDialog from "@/features/landing/components/ApplyTemplateDialog";
import ABTestSheet from "@/features/ab-testing/components/ABTestSheet";
import VersionHistoryDialog from "@/features/section-versions/components/VersionHistoryDialog";
import {
  useSections,
  useSaveSection,
  useDeleteSection,
  useCreateSection,
  useReorderSections,
  useCloneSection,
} from "@/features/landing/hooks/useSections";
import { saveVersion } from "@/features/section-versions/api";
import { notify, confirmDeleteText } from "@/features/shared/helpers/messages";
import type { SectionPage, LandingSectionRow, ReusableBlock } from "@/features/landing/types";

type TemplateRow = {
  id: string;
  name: string;
  description?: string;
  section_type: string;
  content: Record<string, unknown>;
};

const PAGES: { value: SectionPage; label: string }[] = [
  { value: "home", label: "Strona główna" },
  { value: "features", label: "Funkcje" },
  { value: "pricing", label: "Cennik" },
  { value: "contact", label: "Kontakt" },
];

export default function LandingBuilderPage() {
  const [activePage, setActivePage] = useState<SectionPage>("home");
  const { data: sections, isLoading } = useSections(activePage);
  const saveMutation = useSaveSection(activePage);
  const deleteMutation = useDeleteSection(activePage);
  const createMutation = useCreateSection(activePage);
  const reorderMutation = useReorderSections(activePage);
  const cloneMutation = useCloneSection(activePage);

  const [editingSection, setEditingSection] = useState<LandingSectionRow | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [promptSheetOpen, setPromptSheetOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [templateSectionId, setTemplateSectionId] = useState<string | null>(null);
  const [templateSectionType, setTemplateSectionType] = useState<string>("");
  const [versionSectionId, setVersionSectionId] = useState<string | null>(null);
  const [abTestSection, setAbTestSection] = useState<LandingSectionRow | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const sorted = sections ?? [];
      const oldIndex = sorted.findIndex((s) => s.id === active.id);
      const newIndex = sorted.findIndex((s) => s.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = [...sorted];
      const [moved] = reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, moved);
      reorderMutation.mutate(reordered.map((s) => s.id));
    },
    [sections, reorderMutation],
  );

  const handleEdit = useCallback((section: LandingSectionRow) => {
    setEditingSection(section);
    setEditorOpen(true);
  }, []);

  const handleSave = useCallback(
    async (
      id: string,
      updates: Partial<
        Pick<
          LandingSectionRow,
          "content" | "is_published" | "custom_css" | "publish_at" | "translations" | "animation" | "animation_delay"
        >
      >,
    ) => {
      await saveMutation.mutateAsync({ id, updates });
      const section = (sections ?? []).find((s) => s.id === id);
      if (section && updates.content) {
        await saveVersion(
          id,
          updates.content as Record<string, unknown>,
          updates.custom_css || "",
          "Automatyczny zapis",
        ).catch(() => {});
      }
      notify.success("Sekcja zapisana");
    },
    [saveMutation, sections],
  );

  const handleDelete = useCallback(async () => {
    if (!deleteConfirmId) return;
    await deleteMutation.mutateAsync(deleteConfirmId);
    setDeleteConfirmId(null);
    notify.success("Sekcja usunięta");
  }, [deleteConfirmId, deleteMutation]);

  const handleTogglePublish = useCallback(
    async (section: LandingSectionRow) => {
      await saveMutation.mutateAsync({ id: section.id, updates: { is_published: !section.is_published } });
    },
    [saveMutation],
  );

  const handleClone = useCallback(
    async (id: string) => {
      await cloneMutation.mutateAsync(id);
      notify.success("Sekcja zduplikowana");
    },
    [cloneMutation],
  );

  const handleAddSection = useCallback(
    async (type: string) => {
      const nextOrder = (sections ?? []).length;
      await createMutation.mutateAsync({ page: activePage, section_type: type, sort_order: nextOrder, content: {} });
      setAddDialogOpen(false);
      notify.success("Sekcja dodana");
    },
    [activePage, sections, createMutation],
  );

  const handleAddBlock = useCallback(
    async (block: ReusableBlock) => {
      const nextOrder = (sections ?? []).length;
      await createMutation.mutateAsync({
        page: activePage,
        section_type: block.section_type,
        sort_order: nextOrder,
        content: block.content as Record<string, unknown>,
      });
      setAddDialogOpen(false);
      notify.success("Blok dodany jako sekcja");
    },
    [activePage, sections, createMutation],
  );

  const handleSelectTemplate = useCallback(
    async (tpl: TemplateRow) => {
      const nextOrder = (sections ?? []).length;
      await createMutation.mutateAsync({
        page: activePage,
        section_type: tpl.section_type,
        sort_order: nextOrder,
        content: tpl.content,
      });
      setAddDialogOpen(false);
      notify.success("Szablon dodany jako sekcja");
    },
    [activePage, sections, createMutation],
  );

  const handleApplyTemplate = useCallback(
    async (content: Record<string, unknown>) => {
      if (!templateSectionId) return;
      await saveMutation.mutateAsync({ id: templateSectionId, updates: { content } });
      notify.success("Szablon zastosowany");
      setTemplateSectionId(null);
    },
    [templateSectionId, saveMutation],
  );

  const handleRestoreVersion = useCallback(
    async (content: Record<string, unknown>, customCss: string) => {
      if (!versionSectionId) return;
      await saveMutation.mutateAsync({ id: versionSectionId, updates: { content, custom_css: customCss } });
      notify.success("Wersja przywrócona");
      setVersionSectionId(null);
    },
    [versionSectionId, saveMutation],
  );

  const _handleSaveVersion = useCallback(async (section: LandingSectionRow) => {
    await saveVersion(section.id, section.content, section.custom_css || "");
    notify.success("Wersja zapisana");
  }, []);

  const sectionIds = (sections ?? []).map((s) => s.id);

  return (
    <div>
      <PageHeader
        title="Strona główna — Builder"
        description="Zarządzaj sekcjami, przeciągaj by zmienić kolejność"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href={`/podglad/${activePage}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" /> Podgląd
              </a>
            </Button>
            <Button variant="outline" onClick={() => setPromptSheetOpen(true)}>
              <WandSparkles className="mr-2 h-4 w-4" /> Generuj z CD
            </Button>
            <Button onClick={() => setAddDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Dodaj sekcję
            </Button>
          </div>
        }
      />

      <Tabs value={activePage} onValueChange={(v) => setActivePage(v as SectionPage)}>
        <TabsList>
          {PAGES.map((p) => (
            <TabsTrigger key={p.value} value={p.value}>
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {PAGES.map((p) => (
          <TabsContent key={p.value} value={p.value} className="mt-4">
            {isLoading ? (
              <LoadingState title="Ładowanie sekcji" />
            ) : sections && sections.length > 0 ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={sectionIds} strategy={verticalListSortingStrategy}>
                  <div className="space-y-2">
                    {sections.map((section) => (
                      <SectionCard
                        key={section.id}
                        section={section}
                        onEdit={() => handleEdit(section)}
                        onDelete={() => setDeleteConfirmId(section.id)}
                        onTogglePublish={() => handleTogglePublish(section)}
                        onClone={() => handleClone(section.id)}
                        onApplyTemplate={() => {
                          setTemplateSectionId(section.id);
                          setTemplateSectionType(section.section_type);
                        }}
                        onVersionHistory={() => setVersionSectionId(section.id)}
                        onABTest={() => setAbTestSection(section)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            ) : (
              <EmptyState
                title="Brak sekcji"
                description="Dodaj pierwszą sekcję lub wygeneruj ją z Claude Design."
                action={
                  <div className="flex gap-2 justify-center">
                    <Button variant="outline" onClick={() => setPromptSheetOpen(true)}>
                      <WandSparkles className="mr-2 h-4 w-4" /> Generuj z CD
                    </Button>
                    <Button onClick={() => setAddDialogOpen(true)}>
                      <Plus className="mr-2 h-4 w-4" /> Dodaj sekcję
                    </Button>
                  </div>
                }
              />
            )}
          </TabsContent>
        ))}
      </Tabs>

      <SectionEditorSheet
        section={editingSection}
        open={editorOpen}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) setEditingSection(null);
        }}
        onSave={handleSave}
      />
      <AddSectionDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        onSelect={handleAddSection}
        onSelectBlock={handleAddBlock}
        onSelectTemplate={handleSelectTemplate}
      />
      <PromptGeneratorSheet open={promptSheetOpen} onOpenChange={setPromptSheetOpen} />
      <ApplyTemplateDialog
        open={!!templateSectionId}
        onOpenChange={(open) => {
          if (!open) setTemplateSectionId(null);
        }}
        sectionType={templateSectionType}
        onApply={handleApplyTemplate}
      />
      <VersionHistoryDialog
        sectionId={versionSectionId}
        open={!!versionSectionId}
        onOpenChange={(open) => {
          if (!open) setVersionSectionId(null);
        }}
        onRestore={handleRestoreVersion}
      />
      <ABTestSheet
        section={abTestSection}
        open={!!abTestSection}
        onOpenChange={(open) => {
          if (!open) setAbTestSection(null);
        }}
      />

      <AlertDialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Potwierdź usunięcie</AlertDialogTitle>
            <AlertDialogDescription>{confirmDeleteText("tę sekcję")}</AlertDialogDescription>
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
