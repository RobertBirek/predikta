import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { Cloud, Server, Database, CheckCircle2, Download, RefreshCw, Loader2, Activity } from "lucide-react";
import { useState } from "react";

export type DbConfig = {
  db_type: string;
  is_initialized: boolean;
  supabase_url: string | null;
  initialized_at: string | null;
};

type DatabaseOverviewTabProps = {
  config: DbConfig | null;
  onExport: () => Promise<void>;
  exporting: boolean;
  canManageBackups?: boolean;
  onSeed: () => Promise<void>;
  seeding: boolean;
  onTestConnection: () => Promise<void>;
  testingConnection?: boolean;
};

export function DatabaseOverviewTab({
  config,
  onExport,
  exporting,
  canManageBackups = true,
  onSeed,
  seeding,
  onTestConnection,
  testingConnection,
}: DatabaseOverviewTabProps) {
  const [showSeedConfirm, setShowSeedConfirm] = useState(false);

  const dbIcon = config?.db_type === "current"
    ? <Server className="h-5 w-5 text-primary" />
    : config?.db_type === "supabase"
    ? <Cloud className="h-5 w-5 text-primary" />
    : <Database className="h-5 w-5 text-primary" />;

  const dbLabel = config?.db_type === "current"
    ? "Aktualna baza (self-hosted)"
    : config?.db_type === "supabase"
    ? "Supabase (zewnętrzny)"
    : "PostgreSQL";

  return (
    <div className="space-y-4">
      {/* Connection status */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {dbIcon}
              <div>
                <CardTitle className="text-base">Połączenie z bazą danych</CardTitle>
                <CardDescription>{dbLabel}</CardDescription>
              </div>
            </div>
            <Badge variant={config?.is_initialized ? "default" : "destructive"} className="gap-1">
              {config?.is_initialized ? <><CheckCircle2 className="h-3 w-3" /> Aktywne</> : "Nieskonfigurowane"}
            </Badge>
          </div>
        </CardHeader>
        {config && (
          <CardContent className="text-sm text-muted-foreground space-y-1">
            {config.db_type === "supabase" && config.supabase_url && (
              <p>URL: <span className="font-mono text-foreground">{config.supabase_url}</span></p>
            )}
            {config.initialized_at && (
              <p>Zainicjalizowano: {new Date(config.initialized_at).toLocaleString("pl-PL")}</p>
            )}
          </CardContent>
        )}
      </Card>

      {/* Quick actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Szybkie akcje</CardTitle>
          <CardDescription>
            {canManageBackups ? "Zarządzaj bazą danych" : "Część operacji wymaga roli super_admin"}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {canManageBackups && (
            <Button onClick={onExport} disabled={exporting} variant="outline" size="sm">
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Utwórz backup
            </Button>
          )}
          <Button onClick={onTestConnection} disabled={testingConnection} variant="outline" size="sm">
            {testingConnection ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Activity className="mr-2 h-4 w-4" />}
            Testuj połączenie
          </Button>
        </CardContent>
      </Card>

      {canManageBackups && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Dane domyślne</CardTitle>
                <CardDescription>Załaduj standardowe uprawnienia, ustawienia i konfigurację</CardDescription>
              </div>
              <Button onClick={() => setShowSeedConfirm(true)} variant="outline" size="sm">
                <RefreshCw className="mr-2 h-4 w-4" /> Załaduj seed
              </Button>
            </div>
          </CardHeader>
        </Card>
      )}

      <ConfirmDialog
        open={showSeedConfirm}
        onOpenChange={setShowSeedConfirm}
        title="Załadować dane domyślne?"
        description="Zostaną dodane brakujące uprawnienia, ustawienia rejestracji i konfiguracja brandingu."
        onConfirm={async () => { await onSeed(); setShowSeedConfirm(false); }}
        loading={seeding}
      />
    </div>
  );
}
