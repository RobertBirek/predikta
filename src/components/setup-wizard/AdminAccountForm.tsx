import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PasswordInput } from "@/components/PasswordInput";
import { Shield } from "lucide-react";
import type { InstallMode } from "@/hooks/useSetupWizard";
import type { BackupListItem } from "@/lib/backupsApi";

type AdminAccountFormProps = {
  installMode: InstallMode;
  dataSource: "default" | "backup-list" | "upload" | null;
  sbType: "cloud" | "selfhosted" | null;
  sbUrl: string;
  sbAnonKey: string;
  companyName: string;
  adminEmail: string;
  adminPassword: string;
  backupFile: File | null;
  selectedBackup: string | null;
  availableBackups: BackupListItem[];
  onChangeCompany: (value: string) => void;
  onChangeEmail: (value: string) => void;
  onChangePassword: (value: string) => void;
};

export default function AdminAccountForm({
  installMode, dataSource, sbType, sbUrl, sbAnonKey,
  companyName, adminEmail, adminPassword,
  backupFile, selectedBackup, availableBackups,
  onChangeCompany, onChangeEmail, onChangePassword,
}: AdminAccountFormProps) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-foreground">Podsumowanie i konto administratora</h2>
      <p className="text-muted-foreground text-sm">Przejrzyj konfigurację i utwórz konto super_admin.</p>

      <Card className="bg-muted/50">
        <CardContent className="pt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Tryb:</span>
            <span className="font-medium">
              {installMode === "new" ? "Nowa instalacja" : installMode === "restore" ? "Przywracanie" : "Podłączenie istniejącej"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Typ bazy:</span>
            <span className="font-medium">{sbType === "cloud" ? "Supabase Cloud" : "Supabase Self-hosted"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">URL:</span>
            <span className="font-mono text-xs">{sbUrl}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Anon Key:</span>
            <span className="font-mono text-xs">{sbAnonKey ? `${sbAnonKey.slice(0, 8)}...` : "-"}</span>
          </div>
          {installMode !== "connect" && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Źródło danych:</span>
              <div className="flex items-center gap-2">
                <span className="font-medium">
                  {dataSource === "default"
                    ? "Dane domyślne"
                    : dataSource === "upload"
                      ? backupFile?.name
                      : (availableBackups.find((backup) => backup.id === selectedBackup)?.label
                        || availableBackups.find((backup) => backup.id === selectedBackup)?.backup_key
                        || selectedBackup)}
                </span>
                {dataSource === "default" && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Seed</Badge>}
                {(dataSource === "upload" || dataSource === "backup-list") && <Badge variant="default" className="text-[10px] px-1.5 py-0">Restore</Badge>}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {installMode !== "connect" && dataSource !== "default" && dataSource !== null && (
        <Card className="border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="flex items-start gap-3 pt-4 pb-3">
            <Shield className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-sm text-amber-700 dark:text-amber-300">Uwaga — sesje użytkowników</p>
              <p className="text-sm text-muted-foreground mt-1">
                Po instalacji z backupu konta użytkowników nie będą automatycznie aktywne — wymagane ponowne logowanie.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {installMode === "new" && dataSource === "default" && (
        <div className="space-y-1.5">
          <Label htmlFor="company-name">Nazwa firmy / aplikacji</Label>
          <Input id="company-name" value={companyName} onChange={(e) => onChangeCompany(e.target.value)} placeholder="Moja Firma" />
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" />
          <span className="text-sm text-muted-foreground">To konto będzie miało pełne uprawnienia w systemie.</span>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="admin-email">Email</Label>
          <Input id="admin-email" type="email" value={adminEmail} onChange={(e) => onChangeEmail(e.target.value)} placeholder="admin@example.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="admin-pass">Hasło</Label>
          <PasswordInput id="admin-pass" value={adminPassword} onChange={(e) => onChangePassword(e.target.value)} placeholder="min. 6 znaków" />
        </div>
      </div>
    </div>
  );
}
