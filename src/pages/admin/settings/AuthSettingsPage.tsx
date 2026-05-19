import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { AlertTriangle, Copy, Info, Shield, ShieldAlert } from 'lucide-react';
import { auditSafe } from '@/features/shared/helpers/audit';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { notifyAdmins } from '@/features/shared/helpers/notifyAdmins';
import { validateProviderToggleSafety } from '@/lib/authProvidersSafety';

type ProviderSafe = {
  id: string;
  provider_name: string;
  provider_type: string;
  is_enabled: boolean;
  display_order: number;
  is_configured?: boolean | null;
};

export default function AuthSettingsPage() {
  const [providers, setProviders] = useState<ProviderSafe[]>([]);
  const [loading, setLoading] = useState(true);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(true);
  const [enforceAdmins, setEnforceAdmins] = useState(false);
  const [enforceAll, setEnforceAll] = useState(false);

  const [confirmProvider, setConfirmProvider] = useState<ProviderSafe | null>(null);
  const [confirmMfa, setConfirmMfa] = useState<{ type: 'mfa' | 'enforceAdmins' | 'enforceAll'; next: boolean } | null>(null);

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

  const handleProviderToggle = (provider: ProviderSafe) => {
    const nextEnabled = !provider.is_enabled;
    const safety = validateProviderToggleSafety(providers, provider.id, nextEnabled);
    if (!safety.allowed) {
      toast.error('Nie można wyłączyć ostatniej metody logowania', {
        description: 'System wymaga co najmniej jednej aktywnej metody autoryzacji.',
      });
      return;
    }
    if (provider.is_enabled) {
      setConfirmProvider(provider);
    } else {
      executeProviderToggle(provider);
    }
  };

  const executeProviderToggle = async (provider: ProviderSafe) => {
    const { error } = await supabase
      .from('auth_providers')
      .update({ is_enabled: !provider.is_enabled })
      .eq('id', provider.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    setProviders((ps) => ps.map((p) => (p.id === provider.id ? { ...p, is_enabled: !p.is_enabled } : p)));
    // Audit log is created automatically by the audit_table_change trigger on auth_providers.
    toast.success(`${provider.provider_name} ${!provider.is_enabled ? 'włączony' : 'wyłączony'}`);
    setConfirmProvider(null);

    const { data: { user } } = await supabase.auth.getUser();
    notifyAdmins({
      title: `Zmiana metody logowania: ${provider.provider_name}`,
      message: `Metoda "${provider.provider_name}" została ${!provider.is_enabled ? 'włączona' : 'wyłączona'}.`,
      type: 'warning',
      link: '/admin/settings/auth',
      excludeUserId: user?.id,
    });
  };

  const saveBooleanSetting = async (key: string, value: boolean, description: string) => {
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key, value: value as never, description }, { onConflict: 'key' });

    if (error) {
      toast.error('Nie udało się zapisać ustawienia', { description: error.message });
      return false;
    }

    // Audit log jest tworzony automatycznie przez trigger log_settings_change na app_settings.
    return true;
  };

  const handleMfaAction = (type: 'mfa' | 'enforceAdmins' | 'enforceAll') => {
    const next = type === 'mfa' ? !mfaEnabled : type === 'enforceAdmins' ? !enforceAdmins : !enforceAll;
    if ((type === 'mfa' && mfaEnabled) || (type === 'enforceAdmins' && next) || (type === 'enforceAll' && next)) {
      setConfirmMfa({ type, next });
    } else {
      executeMfaAction(type, next);
    }
  };

  const executeMfaAction = async (type: string, next: boolean) => {
    if (type === 'mfa') {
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
    } else if (type === 'enforceAdmins') {
      const ok = await saveBooleanSetting('mfa_enforced_for_admins', next, 'Whether MFA is required for admins');
      if (!ok) return;
      setEnforceAdmins(next);
      if (next && !mfaEnabled) {
        const enabled = await saveBooleanSetting('mfa_enabled', true, 'Whether MFA/2FA is available to users');
        if (enabled) setMfaEnabled(true);
      }
      toast.success(`Wymuszenie MFA dla administratorów ${next ? 'włączone' : 'wyłączone'}`);
    } else {
      const ok = await saveBooleanSetting('mfa_enforced_for_all', next, 'Whether MFA is required for all users');
      if (!ok) return;
      setEnforceAll(next);
      if (next && !mfaEnabled) {
        const enabled = await saveBooleanSetting('mfa_enabled', true, 'Whether MFA/2FA is available to users');
        if (enabled) setMfaEnabled(true);
      }
      toast.success(`Wymuszenie MFA dla wszystkich ${next ? 'włączone' : 'wyłączone'}`);
    }
    setConfirmMfa(null);

    // Notify other admins about MFA change
    const labels: Record<string, string> = {
      mfa: `MFA ${next ? 'włączone' : 'wyłączone'}`,
      enforceAdmins: `Wymuszenie MFA dla adminów ${next ? 'włączone' : 'wyłączone'}`,
      enforceAll: `Wymuszenie MFA dla wszystkich ${next ? 'włączone' : 'wyłączone'}`,
    };
    const { data: { user } } = await supabase.auth.getUser();
    notifyAdmins({
      title: labels[type] || 'Zmiana ustawień MFA',
      message: `Zmieniono ustawienie autoryzacji dwuskładnikowej.`,
      type: 'warning',
      link: '/admin/settings/auth',
      excludeUserId: user?.id,
    });
  };

  if (loading) {
    return <LoadingState title="Ładowanie ustawień autoryzacji" />;
  }

  const enabledCount = providers.filter((p) => p.is_enabled).length;

  const getMfaConfirmText = () => {
    if (!confirmMfa) return { title: '', description: '' };
    switch (confirmMfa.type) {
      case 'mfa':
        return {
          title: 'Wyłączyć MFA?',
          description: 'Wyłączenie MFA spowoduje również wyłączenie wymuszenia dla administratorów i wszystkich użytkowników. Użytkownicy z już skonfigurowanym TOTP nie będą go mogli używać do logowania.',
        };
      case 'enforceAdmins':
        return {
          title: 'Wymusić MFA dla administratorów?',
          description: 'Administratorzy bez skonfigurowanego TOTP zostaną przekierowani do konfiguracji MFA i nie uzyskają dostępu do panelu do momentu jej ukończenia.',
        };
      case 'enforceAll':
        return {
          title: 'Wymusić MFA dla wszystkich użytkowników?',
          description: 'Wszyscy użytkownicy bez skonfigurowanego TOTP zostaną zmuszeni do jego konfiguracji przy następnym logowaniu. Może to zablokować dostęp wielu użytkownikom.',
        };
    }
  };

  return (
    <div className="space-y-6">
      <SettingsSection title="Metody logowania" description="Włącz lub wyłącz dostępne metody autoryzacji.">
        {enabledCount <= 1 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive dark:border-destructive/30">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="font-medium">Aktywna jest tylko jedna metoda logowania. Jej wyłączenie zablokuje dostęp do systemu.</p>
            </div>
          </div>
        )}
        {providers.map((p) => (
          <div key={p.id} className="rounded-md border">
            <div className="flex items-center justify-between p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{p.provider_name}</span>
                <Badge variant="secondary" className="text-xs">{p.provider_type}</Badge>
              </div>
              <Switch checked={p.is_enabled} onCheckedChange={() => handleProviderToggle(p)} />
            </div>
            {p.provider_type === 'oauth' && (
              <div className="border-t bg-muted/30 px-3 pb-3 pt-2 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground font-medium">URL callback:</span>
                  <div className="flex items-center gap-1">
                    <code className="text-xs bg-background border rounded px-1.5 py-0.5 select-all">
                      {`${import.meta.env.VITE_SUPABASE_URL ?? ''}/auth/v1/callback`}
                    </code>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0"
                      onClick={() => {
                        navigator.clipboard.writeText(`${import.meta.env.VITE_SUPABASE_URL ?? ''}/auth/v1/callback`);
                        toast.success('Skopiowano URL callback');
                      }}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Konfiguracja:</span>
                  {p.is_configured === true ? (
                    <Badge variant="secondary" className="text-xs text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400">Skonfigurowany</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-xs text-amber-700 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400">Wymaga konfiguracji</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  Klucz i secret OAuth muszą być ustawione w zmiennych środowiskowych GoTrue
                  (GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID, GOTRUE_EXTERNAL_GOOGLE_SECRET).
                </p>
              </div>
            )}
          </div>
        ))}
      </SettingsSection>

      <SettingsSection
        title="MFA/TOTP"
        description="Zarządzaj dostępnością i wymuszeniem logowania dwuskładnikowego."
      >
        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium flex items-center gap-1.5"><Shield className="h-3.5 w-3.5" />Udostępnij MFA użytkownikom</p>
            <p className="text-xs text-muted-foreground">Użytkownik może skonfigurować TOTP w zakładce profil.</p>
          </div>
          <Switch checked={mfaEnabled} onCheckedChange={() => handleMfaAction('mfa')} disabled={mfaLoading} />
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Wymuś MFA dla administratorów</p>
            <p className="text-xs text-muted-foreground">Admin i super_admin bez MFA nie przejdzie route guarda.</p>
          </div>
          <Switch checked={enforceAdmins} onCheckedChange={() => handleMfaAction('enforceAdmins')} disabled={mfaLoading || !mfaEnabled} />
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Wymuś MFA dla wszystkich użytkowników</p>
            <p className="text-xs text-muted-foreground">Każde konto bez TOTP zostanie skierowane do konfiguracji MFA.</p>
          </div>
          <Switch checked={enforceAll} onCheckedChange={() => handleMfaAction('enforceAll')} disabled={mfaLoading || !mfaEnabled} />
        </div>

        <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Wymuszenie MFA może zablokować dostęp części użytkowników do czasu konfiguracji TOTP.</p>
        </div>
      </SettingsSection>

      <SettingsHistoryList
        domain="app_settings"
        keys={['mfa_enabled', 'mfa_enforced_for_admins', 'mfa_enforced_for_all']}
        title="Historia zmian ustawień MFA"
        description="Zmiany dotyczące dwuskładnikowego uwierzytelniania."
      />
      <SettingsHistoryList
        domain="auth_providers"
        title="Historia zmian dostawców logowania"
        description="Włączenia/wyłączenia oraz modyfikacje dostawców (sekrety pominięte)."
      />

      {/* Confirm: disable provider */}
      <ConfirmDialog
        open={!!confirmProvider}
        onOpenChange={(open) => { if (!open) setConfirmProvider(null); }}
        title={`Wyłączyć ${confirmProvider?.provider_name}?`}
        description={`Wyłączenie metody "${confirmProvider?.provider_name}" spowoduje, że użytkownicy nie będą mogli się nią logować. Upewnij się, że inna metoda logowania jest aktywna.`}
        confirmLabel="Wyłącz metodę"
        confirmVariant="destructive"
        onConfirm={() => {
          if (confirmProvider) executeProviderToggle(confirmProvider);
        }}
      />

      {/* Confirm: MFA actions */}
      <ConfirmDialog
        open={!!confirmMfa}
        onOpenChange={(open) => { if (!open) setConfirmMfa(null); }}
        title={getMfaConfirmText().title}
        description={getMfaConfirmText().description}
        confirmLabel="Potwierdź zmianę"
        confirmVariant={confirmMfa?.type === 'mfa' ? 'destructive' : 'default'}
        onConfirm={() => {
          if (confirmMfa) executeMfaAction(confirmMfa.type, confirmMfa.next);
        }}
      />
    </div>
  );
}

