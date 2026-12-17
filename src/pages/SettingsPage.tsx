import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { notify } from "@/features/shared/helpers/messages";
import { Monitor, Smartphone, Globe, Bell, BellOff, Mail, Shield, LogOut, Download, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";

type NotificationPrefs = {
  role_changes: boolean;
  account_status: boolean;
  group_changes: boolean;
};

const DEFAULT_PREFS: NotificationPrefs = {
  role_changes: true,
  account_status: true,
  group_changes: true,
};

export default function SettingsPage() {
  const { user } = useAuth();
  useProfile();

  // Notification preferences (stored in app_settings per user)
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifSaving, setNotifSaving] = useState(false);

  // Sessions
  const [currentSession, setCurrentSession] = useState<{
    access_token: string;
    refresh_token: string;
    expires_at?: number;
  } | null>(null);

  // Identity / OAuth providers
  const [identities, setIdentities] = useState<
    Array<{ provider: string; identity_id: string; created_at: string; last_sign_in_at?: string }>
  >([]);
  const [exportingData, setExportingData] = useState(false);
  const [confirmErasure, setConfirmErasure] = useState(false);
  const [requestingErasure, setRequestingErasure] = useState(false);

  const requestErasure = async () => {
    setRequestingErasure(true);
    try {
      const { data, error } = await supabase.rpc("request_account_erasure");
      if (error || !data) throw new Error();
      notify.success("Wniosek o usunięcie konta jest w systemie", `Numer wniosku: ${data}`);
    } catch {
      notify.error("Nie udało się złożyć wniosku. Spróbuj ponownie.");
    } finally {
      setRequestingErasure(false);
    }
  };

  const handleExportData = async () => {
    if (!user) return;
    setExportingData(true);
    try {
      const { data: exportData, error } = await supabase.rpc("export_my_data");
      if (
        error ||
        !exportData ||
        typeof exportData !== "object" ||
        Array.isArray(exportData) ||
        exportData.version !== 2 ||
        exportData.user_id !== user.id ||
        !Array.isArray(exportData.avatars)
      ) {
        throw new Error("Nie udało się pobrać pełnego eksportu dla bieżącego konta.");
      }

      const avatars = [];
      for (const path of exportData.avatars) {
        if (typeof path !== "string" || !path.startsWith(`${user.id}/`))
          throw new Error("Nieprawidłowa ścieżka awatara.");
        const { data: file, error: downloadError } = await supabase.storage.from("avatars").download(path);
        if (downloadError || !file) throw new Error("Nie udało się pobrać awatara. Ponów eksport.");
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
        avatars.push({ path, dataUrl });
      }
      if ((await supabase.auth.getSession()).data.session?.user.id !== user.id) throw new Error("Zmieniono konto.");
      const blob = new Blob([JSON.stringify({ ...exportData, avatars }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `moje-dane-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify.success("Dane pobrane");
    } catch (e: unknown) {
      notify.error("Błąd eksportu danych", e instanceof Error ? e.message : String(e));
    }
    setExportingData(false);
  };
  const loadNotifPrefs = useCallback(async () => {
    if (!user) return;
    setNotifLoading(true);
    const { data } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", `notif_prefs_${user.id}`)
      .maybeSingle();
    if (data?.value && typeof data.value === "object") {
      setNotifPrefs({ ...DEFAULT_PREFS, ...(data.value as Record<string, boolean>) });
    }
    setNotifLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    // Load current session info
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setCurrentSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
        });
      }
    });

    // Load identities
    if (user.identities) {
      setIdentities(
        user.identities.map((id) => ({
          provider: id.provider,
          identity_id: id.identity_id,
          created_at: id.created_at || "",
          last_sign_in_at: id.last_sign_in_at,
        })),
      );
    }

    // Load notification preferences from app_settings
    loadNotifPrefs();
  }, [loadNotifPrefs, user]);

  const saveNotifPrefs = async (prefs: NotificationPrefs) => {
    if (!user) return;
    setNotifSaving(true);
    const key = `notif_prefs_${user.id}`;
    const { error } = await supabase
      .from("app_settings")
      .upsert({ key, value: prefs, description: "User notification preferences" }, { onConflict: "key" });
    if (error) {
      notify.error("Nie udało się zapisać preferencji");
    } else {
      notify.success("Preferencje powiadomień zapisane");
    }
    setNotifSaving(false);
  };

  const toggleNotifPref = (field: keyof NotificationPrefs) => {
    const updated = { ...notifPrefs, [field]: !notifPrefs[field] };
    setNotifPrefs(updated);
    saveNotifPrefs(updated);
  };

  const handleSignOutAll = async () => {
    await supabase.auth.signOut({ scope: "global" });
    notify.success("Wylogowano ze wszystkich sesji");
  };

  const providerLabel = (provider: string) => {
    const labels: Record<string, string> = {
      email: "Email / Hasło",
      google: "Google",
      apple: "Apple",
      phone: "Telefon (SMS)",
    };
    return labels[provider] || provider;
  };

  const providerIcon = (provider: string) => {
    switch (provider) {
      case "google":
        return <Globe className="h-4 w-4" />;
      case "email":
        return <Mail className="h-4 w-4" />;
      default:
        return <Shield className="h-4 w-4" />;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Ustawienia" description="Zarządzaj sesjami, kontami i preferencjami powiadomień." />

      {/* Sessions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Monitor className="h-5 w-5" /> Sesje
          </CardTitle>
          <CardDescription>Zarządzanie aktywnymi sesjami logowania</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {currentSession && (
            <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
              <div className="flex items-center gap-3">
                <Smartphone className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Bieżąca sesja</p>
                  <p className="text-xs text-muted-foreground">
                    {currentSession.expires_at
                      ? `Wygasa ${formatDistanceToNow(new Date(currentSession.expires_at * 1000), { addSuffix: true, locale: pl })}`
                      : "Aktywna"}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs">
                Aktywna
              </Badge>
            </div>
          )}

          <Separator />

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Wyloguj ze wszystkich urządzeń</p>
              <p className="text-xs text-muted-foreground">
                Spowoduje wylogowanie ze wszystkich sesji, łącznie z bieżącą.
              </p>
            </div>
            <Button variant="destructive" size="sm" onClick={handleSignOutAll}>
              <LogOut className="mr-2 h-4 w-4" /> Wyloguj wszędzie
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* OAuth / Connected Accounts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" /> Powiązane konta
          </CardTitle>
          <CardDescription>Metody logowania powiązane z Twoim kontem</CardDescription>
        </CardHeader>
        <CardContent>
          {identities.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak powiązanych kont.</p>
          ) : (
            <div className="space-y-3">
              {identities.map((identity) => (
                <div key={identity.identity_id} className="flex items-center justify-between p-3 rounded-lg border">
                  <div className="flex items-center gap-3">
                    {providerIcon(identity.provider)}
                    <div>
                      <p className="text-sm font-medium">{providerLabel(identity.provider)}</p>
                      <p className="text-xs text-muted-foreground">
                        Połączono{" "}
                        {identity.created_at
                          ? formatDistanceToNow(new Date(identity.created_at), { addSuffix: true, locale: pl })
                          : "—"}
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    Połączono
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notification Preferences */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" /> Preferencje powiadomień
          </CardTitle>
          <CardDescription>Wybierz, o czym chcesz być informowany</CardDescription>
        </CardHeader>
        <CardContent>
          {notifLoading ? (
            <p className="text-sm text-muted-foreground">Ładowanie...</p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="notif-role" className="flex items-center gap-2 cursor-pointer">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Zmiany ról</p>
                    <p className="text-xs text-muted-foreground">Gdy Twoja rola zostanie zmieniona</p>
                  </div>
                </Label>
                <Switch
                  id="notif-role"
                  checked={notifPrefs.role_changes}
                  onCheckedChange={() => toggleNotifPref("role_changes")}
                  disabled={notifSaving}
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <Label htmlFor="notif-status" className="flex items-center gap-2 cursor-pointer">
                  <BellOff className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Status konta</p>
                    <p className="text-xs text-muted-foreground">Aktywacja, dezaktywacja, zawieszenie konta</p>
                  </div>
                </Label>
                <Switch
                  id="notif-status"
                  checked={notifPrefs.account_status}
                  onCheckedChange={() => toggleNotifPref("account_status")}
                  disabled={notifSaving}
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <Label htmlFor="notif-group" className="flex items-center gap-2 cursor-pointer">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Zmiany w grupach</p>
                    <p className="text-xs text-muted-foreground">Dodanie lub usunięcie z grupy</p>
                  </div>
                </Label>
                <Switch
                  id="notif-group"
                  checked={notifPrefs.group_changes}
                  onCheckedChange={() => toggleNotifPref("group_changes")}
                  disabled={notifSaving}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      {/* GDPR Export */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" /> Eksport danych (RODO)
          </CardTitle>
          <CardDescription>
            Pobierz dane konta, awatary, zgody, historię aktywności, dziennik i zapisane zestawy. Plik JSON nie zawiera
            haseł ani wartości kluczy API.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" disabled={exportingData} onClick={handleExportData}>
            {exportingData ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Pobierz moje dane (JSON)
          </Button>
        </CardContent>
      </Card>
      <Button variant="destructive" disabled={requestingErasure} onClick={() => setConfirmErasure(true)}>
        Złóż wniosek o usunięcie konta
      </Button>
      <ConfirmDialog
        open={confirmErasure}
        onOpenChange={setConfirmErasure}
        loading={requestingErasure}
        title="Złożyć wniosek o usunięcie konta?"
        confirmLabel="Złóż wniosek"
        description="Po zatwierdzeniu przez administratora konto, awatary i prywatne dane zostaną nieodwracalnie usunięte. Zapisy audytu i rozliczeń podlegają retencji. Przed złożeniem wniosku możesz pobrać kopię danych."
        onConfirm={requestErasure}
      />
    </div>
  );
}
