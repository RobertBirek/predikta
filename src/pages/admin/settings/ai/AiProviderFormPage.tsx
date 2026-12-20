import { ArrowLeft, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";
import { TabErrorBadge } from "@/components/ai-providers/utils";
import { BasicInfoTab } from "@/components/ai-providers/BasicInfoTab";
import { ConnectionTab } from "@/components/ai-providers/ConnectionTab";
import { SyncTab } from "@/components/ai-providers/SyncTab";
import { BudgetTab } from "@/components/ai-providers/BudgetTab";
import { useAiProviderForm } from "@/hooks/useAiProviderForm";

export default function AiProviderFormPage() {
  const {
    navigate,
    loading,
    managePermissionLoading,
    canManageProvider,
    isEdit,
    original,
    form,
    errors,
    activeTab,
    canManageBudget,
    confirmBaseUrl,
    confirmDiscard,
    pendingSave,
    testingConn,
    syncingModels,
    canTest,
    canSync,
    isAzure,
    helpText,
    currencyOptions,
    errorCountByTab,
    set,
    setActiveTab,
    setConfirmBaseUrl,
    setConfirmDiscard,
    handleSave,
    handleBack,
    handleTest,
    handleSync,
    doSave,
  } = useAiProviderForm();

  if (loading || managePermissionLoading) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <LoadingState />
      </>
    );
  }

  if (!canManageProvider) {
    return (
      <>
        <PageHeader title="Provider AI" showBreadcrumbs={false} />
        <ErrorState title="Brak uprawnienia" description="Nie masz uprawnienia do zarządzania providerami AI." />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? `Edycja: ${original?.name ?? ""}` : "Nowy provider AI"}
        description="Konfiguracja providera AI używanego w systemie. Sekret jest zapisywany w bezpiecznym magazynie i nie będzie widoczny po zapisie."
        showBreadcrumbs={false}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleBack}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Wróć
            </Button>
            <Button onClick={handleSave} disabled={pendingSave}>
              <Save className="mr-2 h-4 w-4" /> {pendingSave ? "Zapisywanie…" : "Zapisz"}
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="basic">
            Dane podstawowe
            <TabErrorBadge count={errorCountByTab.basic} />
          </TabsTrigger>
          <TabsTrigger value="connection">
            Połączenie
            <TabErrorBadge count={errorCountByTab.connection} />
          </TabsTrigger>
          <TabsTrigger value="sync">Synchronizacja</TabsTrigger>
          {canManageBudget && (
            <TabsTrigger value="budget">
              Budżet
              <TabErrorBadge count={errorCountByTab.budget} />
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="basic">
          <BasicInfoTab form={form} errors={errors} isEdit={isEdit} helpText={helpText} onSet={set} />
        </TabsContent>

        <TabsContent value="connection">
          <ConnectionTab
            form={form}
            errors={errors}
            isEdit={isEdit}
            original={original}
            isAzure={isAzure}
            onSet={set}
          />
        </TabsContent>

        <TabsContent value="sync">
          <SyncTab
            form={form}
            isEdit={isEdit}
            canTest={canTest}
            canSync={canSync}
            testingConn={testingConn}
            syncingModels={syncingModels}
            onSet={set}
            onTest={handleTest}
            onSync={handleSync}
          />
        </TabsContent>

        <TabsContent value="budget">
          <BudgetTab form={form} errors={errors} currencyOptions={currencyOptions} onSet={set} />
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-0 z-10 mt-6 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <Button variant="outline" onClick={handleBack}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Wróć
        </Button>
        <Button onClick={handleSave} disabled={pendingSave}>
          <Save className="mr-2 h-4 w-4" /> {pendingSave ? "Zapisywanie…" : "Zapisz"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={(open) => {
          if (!open) setConfirmDiscard(false);
        }}
        title="Porzucić niezapisane zmiany?"
        description="W formularzu są niezapisane zmiany. Jeśli wyjdziesz, zostaną utracone."
        confirmLabel="Porzuć zmiany"
        confirmVariant="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          navigate(-1);
        }}
      />

      <ConfirmDialog
        open={!!confirmBaseUrl}
        onOpenChange={(open) => {
          if (!open) setConfirmBaseUrl(null);
        }}
        title="Zmienić Base URL providera?"
        description={`Zmieniasz endpoint z „${confirmBaseUrl?.from}" na „${confirmBaseUrl?.to}". Wszystkie zapytania będą trafiać pod nowy adres. Zalecane jest ponowne wykonanie synchronizacji.`}
        confirmLabel="Zmień Base URL"
        confirmVariant="destructive"
        onConfirm={() => {
          setConfirmBaseUrl(null);
          doSave();
        }}
      />
    </div>
  );
}
