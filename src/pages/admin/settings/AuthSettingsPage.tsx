import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Shield } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';

type ProviderSafe = {
  id: string;
  provider_name: string;
  provider_type: string;
  is_enabled: boolean;
  display_order: number;
};

export default function AuthSettingsPage() {
  const [providers, setProviders] = useState<ProviderSafe[]>([]);
  const [loading, setLoading] = useState(true);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(true);
  const [enforceAdmins, setEnforceAdmins] = useState(false);
  const [enforceAll, setEnforceAll] = useState(false);

  useEffect(() => {
    const fetchProviders = async () => {
      const { data } = await supabase.from('auth_providers_safe' as never).select('*').order('display_order');
      if (data) setProviders(data as unknown as ProviderSafe[]);
      setLoading(false);
    };

    const fetchMfaSettings = async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['mfa_enabled', 'mfa_enforced_for_admins', 'mfa_enforced_for_all']);

      const map = new Map((data || []).map((row) => [row.key, row.value]));
      setMfaEnabled(map.get('mfa_enabled') === true || map.get('mfa_enabled') === 'true');
      setEnforceAdmins(map.get('mfa_enforced_for_admins') === true || map.get('mfa_enforced_for_admins') === 'true');
      setEnforceAll(map.get('mfa_enforced_for_all') === true || map.get('mfa_enforced_for_all') === 'true');
      setMfaLoading(false);
    };

    fetchProviders();
    fetchMfaSettings();
  }, []);

  const toggleProvider = async (provider: ProviderSafe) => {
    const enabledCount = providers.filter((p) => p.is_enabled).length;
    if (provider.is_enabled && enabledCount <= 1) {
      toast.error('Nie można wyłączyć ostatniej metody logowania');
      return;
    }

    const { error } = await supabase
      .from('auth_providers')
      .update({ is_enabled: !provider.is_enabled })
      .eq('id', provider.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    setProviders((ps) => ps.map((p) => (p.id === provider.id ? { ...p, is_enabled: !p.is_enabled } : p)));
    await auditSafe('settings.updated', {
      entityType: 'auth_provider',
      entityId: provider.id,
      details: { provider_name: provider.provider_name, is_enabled: !provider.is_enabled },
    });
    toast.success(`${provider.provider_name} ${!provider.is_enabled ? 'włączony' : 'wyłączony'}`);
  };

  const saveBooleanSetting = async (key: string, value: boolean, description: string) => {
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key, value: value as never, description }, { onConflict: 'key' });

    if (error) {
      toast.error('Nie udało się zapisać ustawienia', { description: error.message });
      return false;
    }

    await auditSafe('settings.updated', { entityType: 'app_settings', entityId: key, details: { key, value } });
    return true;
  };

  const toggleMfa = async () => {
    const next = !mfaEnabled;
    const ok = await saveBooleanSetting('mfa_enabled', next, 'Whether MFA/2FA is available to users');
    if (!ok) return;

    if (!next) {
      await saveBooleanSetting('mfa_enforced_for_admins', false, 'Whether MFA is required for admins');
      await saveBooleanSetting('mfa_enforced_for_all', false, 'Whether MFA is required for all users');
      setEnforceAdmins(false);
      setEnforceAll(false);
    }

    setMfaEnabled(next);
    toast.success(`2FA ${next ? 'włączone' : 'wyłączone'} dla użytkowników`);
  };

  const toggleEnforceAdmins = async () => {
    const next = !enforceAdmins;
    const ok = await saveBooleanSetting('mfa_enforced_for_admins', next, 'Whether MFA is required for admins');
    if (!ok) return;

    setEnforceAdmins(next);
    if (next && !mfaEnabled) {
      const enabled = await saveBooleanSetting('mfa_enabled', true, 'Whether MFA/2FA is available to users');
      if (enabled) setMfaEnabled(true);
    }
    toast.success(`Wymuszenie MFA dla administratorów ${next ? 'włączone' : 'wyłączone'}`);
  };

  const toggleEnforceAll = async () => {
    const next = !enforceAll;
    const ok = await saveBooleanSetting('mfa_enforced_for_all', next, 'Whether MFA is required for all users');
    if (!ok) return;

    setEnforceAll(next);
    if (next && !mfaEnabled) {
      const enabled = await saveBooleanSetting('mfa_enabled', true, 'Whether MFA/2FA is available to users');
      if (enabled) setMfaEnabled(true);
    }
    toast.success(`Wymuszenie MFA dla wszystkich ${next ? 'włączone' : 'wyłączone'}`);
  };

  if (loading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Metody logowania</CardTitle>
          <CardDescription>Włącz lub wyłącz dostępne metody autoryzacji.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {providers.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border p-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.provider_name}</span>
                  <Badge variant="secondary">{p.provider_type}</Badge>
                </div>
              </div>
              <Switch checked={p.is_enabled} onCheckedChange={() => toggleProvider(p)} />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            MFA/TOTP
          </CardTitle>
          <CardDescription>
            Zarządzaj dostępnością i wymuszeniem logowania dwuskładnikowego.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <p className="font-medium">Udostępnij MFA użytkownikom</p>
              <p className="text-sm text-muted-foreground">Użytkownik może skonfigurować TOTP w zakładce profil.</p>
            </div>
            <Switch checked={mfaEnabled} onCheckedChange={toggleMfa} disabled={mfaLoading} />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <p className="font-medium">Wymuś MFA dla administratorów</p>
              <p className="text-sm text-muted-foreground">Admin i super_admin bez MFA nie przejdzie route guarda.</p>
            </div>
            <Switch checked={enforceAdmins} onCheckedChange={toggleEnforceAdmins} disabled={mfaLoading || !mfaEnabled} />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <p className="font-medium">Wymuś MFA dla wszystkich użytkowników</p>
              <p className="text-sm text-muted-foreground">Każde konto bez TOTP zostanie skierowane do konfiguracji MFA.</p>
            </div>
            <Switch checked={enforceAll} onCheckedChange={toggleEnforceAll} disabled={mfaLoading || !mfaEnabled} />
          </div>

          <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4" />Wymuszenie MFA może zablokować dostęp części użytkowników do czasu konfiguracji TOTP.</p>
          </div>
        </CardContent>
      </Card>

      <SettingsHistoryList keys={['mfa_enabled', 'mfa_enforced_for_admins', 'mfa_enforced_for_all']} />
    </div>
  );
}
