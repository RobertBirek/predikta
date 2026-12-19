import {ChatRouting} from "./components/ChatRouting";
import {scopes} from "@/features/ai-providers/routing";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, ChevronUp, ChevronDown, Pencil, Trash2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { useHasPermission } from "@/hooks/useHasPermission";
import { notify, MSG } from "@/features/shared/helpers/messages";
import {
  listRegisteredModels,
  listAiProviders,
  getUsageSummary,
  reorderRegisteredModels,
  deleteRegisteredModel,
  upsertRegisteredModel,
} from "@/lib/aiProvidersApi";
import { MODEL_CATEGORY_LABELS, MODEL_CATEGORY_ORDER } from "@/features/ai-providers/constants";
import type { ModelCategory, RegisteredModel } from "@/features/ai-providers/types";
import { RegisterModelDialog } from "./components/RegisterModelDialog";
import { ModelParamsDialog } from "./components/ModelParamsDialog";
import { ModelUsageBadge } from "./components/ModelUsageBadge";

export default function AiModelsTab() {
  const queryClient = useQueryClient();
  const { allowed: canManage } = useHasPermission("ai.models.manage");
  const { allowed: canReadUsage } = useHasPermission("ai.usage.read");

  const {
    data: models,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["ai-registered-models"],
    queryFn: () => listRegisteredModels(),
  });
  const { data: providersData } = useQuery({
    queryKey: ["ai-providers", "list"],
    queryFn: () => listAiProviders(),
  });
  const { data: usage } = useQuery({
    queryKey: ["ai-usage-summary"],
    queryFn: () => getUsageSummary(),
    enabled: canReadUsage,
  });

  const providerName = useMemo(() => {
    const map = new Map<string, string>();
    (providersData?.data ?? []).forEach((p) => map.set(p.id, p.name));
    return map;
  }, [providersData]);

  const usageByModel = useMemo(() => {
    const map = new Map<string, { input: number; output: number; pln: number }>();
    (usage?.by_model ?? []).forEach((u) => {
      const key = `${u.provider_id}::${u.model_id}`;
      const prev = map.get(key) ?? { input: 0, output: 0, pln: 0 };
      map.set(key, {
        input: prev.input + Number(u.input_tokens ?? 0),
        output: prev.output + Number(u.output_tokens ?? 0),
        pln: prev.pln + Number(u.cost_pln ?? 0),
      });
    });
    return map;
  }, [usage]);

  const byCategory = useMemo(() => {
    const map = new Map<ModelCategory, RegisteredModel[]>();
    (models ?? []).forEach((m) => {
      const arr = map.get(m.category) ?? [];
      arr.push(m);
      map.set(m.category, arr);
    });
    for (const arr of map.values()) arr.sort((a, b) => a.priority - b.priority);
    return map;
  }, [models]);

  const [addOpen, setAddOpen] = useState(false);
  const [addCategory, setAddCategory] = useState<ModelCategory | undefined>(undefined);
  const [editModel, setEditModel] = useState<RegisteredModel | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RegisteredModel | null>(null);

  const reorderMutation = useMutation({
    mutationFn: ({ category, ids }: { category: ModelCategory; ids: string[] }) =>
      reorderRegisteredModels(category, ids),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai-registered-models"] }),
    onError: (e: Error) => notify.error(MSG.ACTION_ERROR, e.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (m: RegisteredModel) =>
      upsertRegisteredModel({
        id: m.id,
        category: m.category,
        provider_id: m.provider_id,
        source_model_id: m.source_model_id,
        display_name: m.display_name,
        notes: m.notes,
        params: m.params,
        is_enabled: !m.is_enabled,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai-registered-models"] }),
    onError: (e: Error) => notify.error(MSG.ACTION_ERROR, e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRegisteredModel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-registered-models"] });
      notify.success(MSG.DELETED, "Model usunięty z sekcji.");
      setConfirmDelete(null);
    },
    onError: (e: Error) => notify.error(MSG.ACTION_ERROR, e.message),
  });

  const move = (category: ModelCategory, index: number, dir: -1 | 1) => {
    const arr = [...(byCategory.get(category) ?? [])];
    const target = index + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[index], arr[target]] = [arr[target], arr[index]];
    reorderMutation.mutate({ category, ids: arr.map((m) => m.id) });
  };

  const openAdd = (category?: ModelCategory) => {
    setAddCategory(category);
    setAddOpen(true);
  };

  if (isLoading) {
    return (
      <>
        <PageHeader
          title="Modele AI"
          description="Przypisz modele providerów do sekcji i ustaw kolejność fallbacku."
          showBreadcrumbs={false}
        />
        <LoadingState />
      </>
    );
  }
  if (isError) {
    return (
      <>
        <PageHeader title="Modele AI" showBreadcrumbs={false} />
        <ErrorState action={<Button onClick={() => refetch()}>Spróbuj ponownie</Button>} />
      </>
    );
  }

  const total = models?.length ?? 0;

  return (
    <div>
      <PageHeader
        title="Modele AI"
        description="Przypisz modele dodanych providerów do sekcji funkcjonalnych. W czacie wybór zależy od zastosowania i kolejności włączonych modeli."
        showBreadcrumbs={false}
        actions={
          canManage && (
            <Button onClick={() => openAdd()}>
              <Plus className="mr-2 h-4 w-4" /> Dodaj model
            </Button>
          )
        }
      />

      {total>0&&<ChatRouting models={byCategory.get("chat")??[]} providers={providersData?.data??[]}/>}
      {total === 0 ? (
        <EmptyState
          icon={<Layers className="h-8 w-8" />}
          title="Nie przypisano jeszcze żadnego modelu"
          description="Dodaj model z istniejącego providera do wybranej sekcji (chat, embeddings, search…)."
          action={
            canManage && (
              <Button onClick={() => openAdd()}>
                <Plus className="mr-2 h-4 w-4" /> Dodaj model
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {MODEL_CATEGORY_ORDER.filter((c) => (byCategory.get(c)?.length ?? 0) > 0).map((category) => {
            const rows = byCategory.get(category) ?? [];
            const primaryId = rows.find((m) => m.is_enabled)?.id;
            return (
              <Card key={category}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-base">
                    {MODEL_CATEGORY_LABELS[category].label}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {MODEL_CATEGORY_LABELS[category].group}
                    </span>
                  </CardTitle>
                  {canManage && (
                    <Button variant="outline" size="sm" onClick={() => openAdd(category)}>
                      <Plus className="mr-1 h-3 w-3" /> Dodaj
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {rows.map((m, index) => {
                    const u = usageByModel.get(`${m.provider_id}::${m.source_model_id}`);
                    return (
                      <div key={m.id} className="flex items-center gap-3 rounded-md border p-3">
                        {canManage && (
                          <div className="flex flex-col">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-5 w-5"
                              disabled={index === 0}
                              onClick={() => move(category, index, -1)}
                              aria-label="W górę"
                            >
                              <ChevronUp className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-5 w-5"
                              disabled={index === rows.length - 1}
                              onClick={() => move(category, index, 1)}
                              aria-label="W dół"
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{m.display_name || m.source_model_id}</span>
                            {category==="chat"?<Badge variant="secondary">{scopes[String(m.params?.predikta_scope??"all")]}</Badge>:m.id === primaryId ? (
                              <Badge>Podstawowy</Badge>
                            ) : m.is_enabled ? (
                              <Badge variant="secondary">Fallback</Badge>
                            ) : null}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {providerName.get(m.provider_id) ?? "—"} · {m.source_model_id}
                          </div>
                        </div>
                        {canReadUsage && (
                          <ModelUsageBadge
                            inputTokens={u?.input ?? 0}
                            outputTokens={u?.output ?? 0}
                            costPln={u?.pln ?? 0}
                          />
                        )}
                        <Switch
                          checked={m.is_enabled}
                          onCheckedChange={() => toggleMutation.mutate(m)}
                          disabled={!canManage}
                          aria-label="Aktywny"
                        />
                        {canManage && (
                          <>
                            <Button variant="ghost" size="icon" title="Edytuj" onClick={() => setEditModel(m)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Usuń"
                              className="text-destructive"
                              onClick={() => setConfirmDelete(m)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <RegisterModelDialog open={addOpen} onOpenChange={setAddOpen} defaultCategory={addCategory} />
      <ModelParamsDialog
        open={!!editModel}
        onOpenChange={(o) => {
          if (!o) setEditModel(null);
        }}
        model={editModel}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(o) => {
          if (!o) setConfirmDelete(null);
        }}
        title="Usunąć model z sekcji?"
        description={`Model „${confirmDelete?.display_name || confirmDelete?.source_model_id}" zostanie usunięty z tej sekcji. Provider i jego katalog modeli pozostaną nietknięte.`}
        confirmLabel="Usuń"
        confirmVariant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
        }}
      />
    </div>
  );
}
