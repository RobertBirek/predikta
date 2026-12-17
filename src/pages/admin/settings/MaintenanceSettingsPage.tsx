import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { notify } from "@/features/shared/helpers/messages";
import { Construction, Loader2, AlertTriangle, ShieldAlert } from "lucide-react";
import { useMaintenanceMode } from "@/hooks/useMaintenanceMode";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { notifyAdmins } from "@/features/shared/helpers/notifyAdmins";
import { supabase } from "@/integrations/supabase/client";

export default function MaintenanceSettingsPage() {
  const { maintenance, loading, setMaintenanceMode } = useMaintenanceMode();
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [pageHeadline, setPageHeadline] = useState("Wkrótce wracamy");
  const [pageDescription, setPageDescription] = useState(
    "Strona jest w trakcie prac technicznych. Przepraszamy za niedogodności.",
  );
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setEnabled(maintenance.enabled);
    setMessage(maintenance.message || "");
    const mc = (maintenance as { page_content?: { headline?: string; description?: string } }).page_content;
    if (mc) {
      setPageHeadline(mc.headline || "Wkrótce wracamy");
      setPageDescription(mc.description || "");
    }
  }, [maintenance]);

  const handleSave = () => {
    if (enabled && !maintenance.enabled) {
      setConfirmOpen(true);
      return;
    }
    executeSave();
  };

  const executeSave = async () => {
    setSaving(true);
    const pageContent = {
      headline: pageHeadline,
      description: pageDescription,
      show_countdown: false,
      target_date: "",
    };
    const { error } = await setMaintenanceMode(enabled, message, pageContent);
    if (error) {
      notify.error("Nie udało się zapisać ustawień");
    } else {
      notify.success(enabled ? "Tryb konserwacji włączony" : "Tryb konserwacji wyłączony");

      const {
        data: { user },
      } = await supabase.auth.getUser();
      notifyAdmins({
        title: enabled ? "Tryb konserwacji włączony" : "Tryb konserwacji wyłączony",
        message: enabled
          ? "Użytkownicy zostali zablokowani. Tylko administratorzy mają dostęp."
          : "Aplikacja jest ponownie dostępna dla wszystkich użytkowników.",
        type: enabled ? "warning" : "success",
        link: "/admin/settings/maintenance",
        excludeUserId: user?.id,
      });
    }
    setSaving(false);
    setConfirmOpen(false);
  };

  if (loading) {
    return <LoadingState title="Ładowanie ustawień konserwacji" />;
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Tryb konserwacji"
        description="Po włączeniu, publiczny serwis i użytkownicy spoza administracji zobaczą stronę serwisową i nie będą mieli dostępu do aplikacji."
      >
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-2 text-sm font-medium">
              <Construction className="h-4 w-4" />
              Włącz tryb konserwacji
            </p>
            <p className="text-xs text-muted-foreground">
              Blokuje publiczny serwis i dostęp użytkowników spoza administracji
            </p>
            <StatusBadge variant="maintenance" status={enabled ? "enabled" : "disabled"} />
          </div>
          <Switch
            id="maintenance-toggle"
            aria-label="Włącz tryb konserwacji"
            checked={enabled}
            onCheckedChange={setEnabled}
          />
        </div>

        {enabled && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive dark:border-destructive/30 dark:text-destructive">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">Tryb konserwacji zablokuje dostęp</p>
                <p className="text-xs mt-0.5 opacity-80">
                  Publiczne trasy, rejestracja i odzyskiwanie hasła zostaną zablokowane. Administratorzy zachowają pełny
                  dostęp, a logowanie admina pozostanie dostępne.
                </p>
              </div>
            </div>
          </div>
        )}

        <SettingsField id="maintenance-msg" label="Dodatkowy komunikat (opcjonalny)">
          <Textarea
            id="maintenance-msg"
            placeholder="Trwają prace konserwacyjne. Prosimy spróbować ponownie później."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
          />
        </SettingsField>
        {enabled && (
          <>
            <SettingsField id="page-headline" label="Nagłówek strony konserwacji">
              <Input value={pageHeadline} onChange={(e) => setPageHeadline(e.target.value)} />
            </SettingsField>
            <SettingsField id="page-desc" label="Opis strony konserwacji">
              <Textarea value={pageDescription} onChange={(e) => setPageDescription(e.target.value)} rows={3} />
            </SettingsField>
          </>
        )}

        <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Administratorzy nigdy nie są blokowani przez tryb konserwacji i mogą go wyłączyć w każdej chwili.</p>
          </div>
        </div>

        <Button onClick={handleSave} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Zapisz
        </Button>
      </SettingsSection>

      <SettingsHistoryList domain="app_settings" keys={["maintenance_mode"]} title="Historia zmian trybu konserwacji" />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Włączyć tryb konserwacji?"
        description="Publiczny serwis oraz wszyscy użytkownicy poza administratorami zostaną natychmiast zablokowani i przekierowani na stronę serwisową. Czy na pewno chcesz kontynuować?"
        confirmLabel="Włącz konserwację"
        confirmVariant="destructive"
        loading={saving}
        onConfirm={executeSave}
      />
    </div>
  );
}
