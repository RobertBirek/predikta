import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useProfile } from '@/hooks/useProfile';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Monitor, Smartphone, Globe, Bell, BellOff, Mail, Shield, LogOut, Unlink, Download, Loader2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { pl } from 'date-fns/locale';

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
  const { user, signOut } = useAuth();
  const { profile, updateProfile } = useProfile();

  // Notification preferences (stored in app_settings per user)
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifSaving, setNotifSaving] = useState(false);

  // Sessions
  const [currentSession, setCurrentSession] = useState<{ access_token: string; refresh_token: string; expires_at?: number } | null>(null);

  // Identity / OAuth providers
  const [identities, setIdentities] = useState<Array<{ provider: string; identity_id: string; created_at: string; last_sign_in_at?: string }>>([]);
  const [exportingData, setExportingData] = useState(false);

  const handleExportData = async () => {
    if (!user) return;
    setExportingData(true);
    try {
      const [profileRes, groupsRes, logsRes, notifsRes, rolesRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', user.id).single(),
        supabase.from('user_groups').select('group_id, groups(name)').eq('user_id', user.id),
        supabase.from('audit_logs').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(500),
        supabase.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(500),
        supabase.from('user_roles').select('role').eq('user_id', user.id),
      ]);

      const exportData = {
        exported_at: new Date().toISOString(),
        user: { id: user.id, email: user.email, created_at: user.created_at },
        profile: profileRes.data,
        roles: rolesRes.data?.map((r: any) => r.role) || [],
        groups: groupsRes.data?.map((g: any) => ({ id: g.group_id, name: (g.groups as any)?.name })) || [],
        audit_logs: logsRes.data || [],
        notifications: notifsRes.data || [],
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `moje-dane-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Dane pobrane');
    } catch (e: any) {
      toast.error('Błąd eksportu danych', { description: e.message });
    }
    setExportingData(false);
  };
  const loadNotifPrefs = useCallback(async () => {
    if (!user) return;
    setNotifLoading(true);
    const { data } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', `notif_prefs_${user.id}`)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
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
          created_at: id.created_at || '',
          last_sign_in_at: (id as any).last_sign_in_at,
        }))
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
      .from('app_settings')
      .upsert({ key, value: prefs as any, description: 'User notification preferences' }, { onConflict: 'key' });
    if (error) {
      toast.error('Nie udało się zapisać preferencji');
    } else {
      toast.success('Preferencje powiadomień zapisane');
    }
    setNotifSaving(false);
  };

  const toggleNotifPref = (field: keyof NotificationPrefs) => {
    const updated = { ...notifPrefs, [field]: !notifPrefs[field] };
    setNotifPrefs(updated);
    saveNotifPrefs(updated);
  };

  const handleSignOutAll = async () => {
    await supabase.auth.signOut({ scope: 'global' });
    toast.success('Wylogowano ze wszystkich sesji');
  };

  const providerLabel = (provider: string) => {
    const labels: Record<string, string> = {
      email: 'Email / Hasło',
      google: 'Google',
      apple: 'Apple',
      phone: 'Telefon (SMS)',
    };
    return labels[provider] || provider;
  };

  const providerIcon = (provider: string) => {
    switch (provider) {
      case 'google':
        return <Globe className="h-4 w-4" />;
      case 'email':
        return <Mail className="h-4 w-4" />;
      default:
        return <Shield className="h-4 w-4" />;
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Ustawienia</h1>
        <p className="text-muted-foreground text-sm">Zarządzaj sesjami, kontami i preferencjami powiadomień.</p>
      </div>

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
                      : 'Aktywna'}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs">Aktywna</Badge>
            </div>
          )}

          <Separator />

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Wyloguj ze wszystkich urządzeń</p>
              <p className="text-xs text-muted-foreground">Spowoduje wylogowanie ze wszystkich sesji, łącznie z bieżącą.</p>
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
                        Połączono {identity.created_at
                          ? formatDistanceToNow(new Date(identity.created_at), { addSuffix: true, locale: pl })
                          : '—'}
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="text-xs">Połączono</Badge>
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
                  onCheckedChange={() => toggleNotifPref('role_changes')}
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
                  onCheckedChange={() => toggleNotifPref('account_status')}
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
                  onCheckedChange={() => toggleNotifPref('group_changes')}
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
            Pobierz kopię wszystkich swoich danych osobowych przechowywanych w systemie.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            disabled={exportingData}
            onClick={handleExportData}
          >
            {exportingData ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Pobierz moje dane (JSON)
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
