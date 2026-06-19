import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, ArrowLeft, CheckCircle2 } from "lucide-react";
import { SetupStepper } from "@/components/SetupStepper";
import { useSetupWizard } from "@/hooks/useSetupWizard";
import EnvDetectedCard from "@/components/setup-wizard/EnvDetectedCard";
import ModeSelectionCards from "@/components/setup-wizard/ModeSelectionCards";
import SupabaseTypeSelection from "@/components/setup-wizard/SupabaseTypeSelection";
import ConnectionForm from "@/components/setup-wizard/ConnectionForm";
import ConnectionTest from "@/components/setup-wizard/ConnectionTest";
import DataSourceSelection from "@/components/setup-wizard/DataSourceSelection";
import DataSourceComparisonTable from "@/components/setup-wizard/DataSourceComparisonTable";
import AdminAccountForm from "@/components/setup-wizard/AdminAccountForm";
import SetupProgress from "@/components/setup-wizard/SetupProgress";

export default function SetupWizardPage() {
  const {
    step, setStep, installMode, setInstallMode, sbType, setSbType,
    sbUrl, setSbUrl, sbAnonKey, setSbAnonKey, sbServiceKey, setSbServiceKey,
    setupToken, setSetupToken, connectionTested, setConnectionTested,
    testingConnection, testError, dataSource, setDataSource,
    backupFile, setBackupFile, loadingBackups, availableBackups, selectedBackup, setSelectedBackup,
    adminEmail, setAdminEmail, adminPassword, setAdminPassword, companyName, setCompanyName,
    executing, logs, progress, initError, setInitError, setProgress, setLogs,
    envDetected, envChecking, envCheckResult, envUrl, envAnonKey, cloudManaged: _cloudManaged,
    handleDetectedConnection, testConnection, executeSetup, handleBackupFileChange,
    canProceed, getEffectiveStep, visibleSteps, lastStepBeforeInit, isOnInitStep,
  } = useSetupWizard();

  function renderStep() {
    const eff = getEffectiveStep();

    switch (eff) {
      case 0:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Tryb instalacji</h2>
            <p className="text-muted-foreground text-sm">Wybierz jak chcesz rozpocząć.</p>
            <EnvDetectedCard
              envDetected={envDetected}
              envChecking={envChecking}
              envCheckResult={envCheckResult}
              envUrl={envUrl}
              onUseConnection={handleDetectedConnection}
            />
            {envDetected && envCheckResult === "ok" && (
              <div className="relative flex items-center justify-center">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t" /></div>
                <span className="relative bg-background px-3 text-xs text-muted-foreground">lub skonfiguruj ręcznie</span>
              </div>
            )}
            <ModeSelectionCards
              installMode={installMode}
              onSelect={(mode) => { setInstallMode(mode); setSbType(null); setConnectionTested(false); }}
            />
          </div>
        );

      case 1:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Typ bazy danych</h2>
            <p className="text-muted-foreground text-sm">Wybierz rodzaj instancji Supabase.</p>
            <SupabaseTypeSelection
              sbType={sbType}
              onSelect={(type) => { setSbType(type); setConnectionTested(false); }}
            />
          </div>
        );

      case 2:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Konfiguracja połączenia</h2>
            <p className="text-muted-foreground text-sm">
              {envDetected && sbUrl === envUrl
                ? "Połączenie wykryte automatycznie. Podaj Service Role Key."
                : sbType === "cloud"
                  ? "Podaj dane projektu Supabase Cloud."
                  : "Podaj dane instancji self-hosted Supabase."}
            </p>
            <ConnectionForm
              sbUrl={sbUrl} sbAnonKey={sbAnonKey} sbServiceKey={sbServiceKey}
              setupToken={setupToken} envDetected={envDetected} envUrl={envUrl}
              envAnonKey={envAnonKey} sbType={sbType}
              onChangeUrl={(v) => { setSbUrl(v); setConnectionTested(false); }}
              onChangeAnonKey={(v) => { setSbAnonKey(v); setConnectionTested(false); }}
              onChangeServiceKey={(v) => { setSbServiceKey(v); setConnectionTested(false); }}
              onChangeSetupToken={(v) => { setSetupToken(v); setConnectionTested(false); }}
            />
          </div>
        );

      case 3:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Test połączenia</h2>
            <p className="text-muted-foreground text-sm">Sprawdź poprawność konfiguracji przed kontynuacją.</p>
            <ConnectionTest
              connectionTested={connectionTested}
              testingConnection={testingConnection}
              testError={testError}
              onTest={testConnection}
              onRetry={() => { setInitError(null); testConnection(); }}
            />
          </div>
        );

      case 4:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Źródło danych</h2>
            <p className="text-muted-foreground text-sm">Wybierz skąd załadować dane do nowej bazy.</p>
            <DataSourceSelection
              dataSource={dataSource}
              backupFile={backupFile}
              loadingBackups={loadingBackups}
              availableBackups={availableBackups}
              selectedBackup={selectedBackup}
              onSelectSource={(s) => { setDataSource(s); if (s === "default") { setBackupFile(null); setSelectedBackup(null); } }}
              onFileChange={handleBackupFileChange}
              onSelectBackup={setSelectedBackup}
            />
            <DataSourceComparisonTable />
          </div>
        );

      case 5:
        return (
          <AdminAccountForm
            installMode={installMode}
            dataSource={dataSource}
            sbType={sbType}
            sbUrl={sbUrl}
            sbAnonKey={sbAnonKey}
            companyName={companyName}
            adminEmail={adminEmail}
            adminPassword={adminPassword}
            backupFile={backupFile}
            selectedBackup={selectedBackup}
            availableBackups={availableBackups}
            onChangeCompany={setCompanyName}
            onChangeEmail={setAdminEmail}
            onChangePassword={setAdminPassword}
          />
        );

      case 6:
        return (
          <SetupProgress
            progress={progress}
            logs={logs}
            executing={executing}
            initError={initError}
            onGoBack={() => { setInitError(null); setProgress(0); setLogs([]); setStep(lastStepBeforeInit); }}
          />
        );
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-xl">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-foreground">Kreator konfiguracji</h1>
          <p className="text-muted-foreground text-sm mt-1">Konfiguracja bazy danych i konta administratora</p>
        </div>

        <SetupStepper steps={visibleSteps} currentStep={step} className="mb-6" />

        <Card>
          <CardContent className="pt-6">
            {renderStep()}

            {!executing && !isOnInitStep && (
              <div className="flex justify-between mt-6 pt-4 border-t">
                <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Wstecz
                </Button>
                {step < lastStepBeforeInit ? (
                  <Button onClick={() => setStep((s) => s + 1)} disabled={!canProceed()}>
                    Dalej <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button onClick={() => { setStep(installMode === "connect" ? 5 : 6); executeSetup(); }} disabled={!canProceed()}>
                    Zainstaluj <CheckCircle2 className="ml-2 h-4 w-4" />
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
