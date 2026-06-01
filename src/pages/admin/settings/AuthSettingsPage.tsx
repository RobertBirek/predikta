import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Switch } from '@/components/ui/switch';
import { notify } from '@/features/shared/helpers/messages';
import { AlertTriangle, KeyRound, Mail, Shield, ShieldAlert, UserCog } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { SettingsHistoryList } from '@/features/shared/forms/SettingsHistoryList';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { notifyAdmins } from '@/features/shared/helpers/notifyAdmins';
import { validateProviderToggleSafety } from '@/lib/authProvidersSafety';
import { toggleAuthProvider, updateMfaSetting } from '@/lib/securitySettingsApi';
import { LoginMethodCard } from './auth/LoginMethodCard';
import { GoogleProviderDetails } from './auth/GoogleProviderDetails';
import { ComingSoonProviders } from './auth/ComingSoonProviders';
import { MfaPolicyStatus } from './auth/MfaPolicyStatus';

type ProviderSafe = {
  id: string;
  provider_name: string;
  provider_type: string;
  is_enabled: boolean;
  display_order: number;
  is_configured?: boolean | null;
};

const PROVIDER_META: Record<
  string,
  { label: string; description: string; icon: JSX.Element }
> = {
  email: {
    label: 'Email i hasło',
    description: 'Klasyczne logowanie adresem e-mail i hasłem. Wymagane dla resetu hasła.',
    icon: <Mail className="h-4 w-4" />,
  },
  google: {
    label: 'Google OAuth',
    description: 'Logowanie kontem Google. Wymaga konfiguracji w GoTrue (self-hosted Supabase).',
    icon: <KeyRound className="h-4 w-4" />,
  },
};

function getProviderMeta(provider: ProviderSafe) {
  const key = provider.provider_name.toLowerCase();
  return (
    PROVIDER_META[key] ?? {
      label: provider.provider_name,
      description: 'Dodatkowy dostawca logowania.',
      icon: <KeyRound className="h-4 w-4" />,
    }
  );
}

export default function AuthSettingsPage() {
  const [providers, setProviders] = useState<ProviderSafe[]>([]);
  const [loading, setLoading] = useState(true);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(true);
  const [enforceAdmins, setEnforceAdmins] = useState(false);
  const [enforceAll, setEnforceAll] = useState(false);

  const [confirmProvider, setConfirmProvider] = useState<ProviderSafe | null>(null);
  const [confirmMfa, setConfirmMfa] = useState<{
    type: 'mfa' | 'enforceAdmins' | 'enforceAll';
    next: boolean;
  } | null>(null);

  useEffect(() => {
    const fetchProviders = async () => {
      const { data, error } = await supabase
        .from('auth_providers_safe' as never)
        .select('*')
        .order('display_order');
      if (error) {
        notify.error('Nie udało się pobrać listy dostawców logowania', {
          description: error.message,
        });
      }
      if (data) setProviders(data as unknown as ProviderSafe[]);
      setLoading(false);
    };

    const fetchMfaSettings = async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['mfa_enabled', 'mfa_enforced_for_admins', 'mfa_enforced_for_all']);

      if (error) {
        notify.error('Nie udało się pobrać ustawień MFA', { description: error.message });
      }

      const map = new Map((data || []).map((row) => [row.key, row.value]));
      setMfaEnabled(map.get('mfa_enabled') === true || map.get('mfa_enabled') === 'true');
      setEnforceAdmins(
        map.get('mfa_enforced_for_admins') === true || map.get('mfa_enforced_for_admins') === 'true',
      );
      setEnforceAll(
        map.get('mfa_enforced_for_all') === true || map.get('mfa_enforced_for_all') === 'true',
      );
      setMfaLoading(false);
    };

    fetchProviders();
    fetchMfaSettings();
  }, []);

  const handleProviderToggle = (provider: ProviderSafe) => {
    const nextEnabled = !provider.is_enabled;
    const safety = validateProviderToggleSafety(providers, provider.id, nextEnabled);
    if (!safety.allowed) {
      notify.error('Nie można wyłączyć ostatniej metody logowania', {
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
    try {
      await toggleAuthProvider(provider.id, !provider.is_enabled);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Nie udało się zmienić metody logowania');
      return;
    }

    setProviders((ps) =>
      ps.map((p) => (p.id === provider.id ? { ...p, is_enabled: !p.is_enabled } : p)),
    );
    notify.success(`${provider.provider_name} ${!provider.is_enabled ? 'włączony' : 'wyłączony'}`);
    setConfirmProvider(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    notifyAdmins({
      title: `Zmiana metody logowania: ${provider.provider_name}`,
      message: `Metoda "${provider.provider_name}" została ${
        !provider.is_enabled ? 'włączona' : 'wyłączona'
      }.`,
      type: 'warning',
      link: '/admin/settings/auth',
      excludeUserId: user?.id,
    });
  };

  const saveBooleanSetting = async (key: string, value: boolean, description: string) => {
    try {
      await updateMfaSetting(key, value, description);
    } catch (error) {
      notify.error('Nie udało się zapisać ustawienia', {
        description: error instanceof Error ? error.message : 'Nieznany błąd',
      });
      return false;
    }
    return true;
  };

  const handleMfaAction = (type: 'mfa' | 'enforceAdmins' | 'enforceAll') => {
    const next =
      type === 'mfa' ? !mfaEnabled : type === 'enforceAdmins' ? !enforceAdmins : !enforceAll;
    if (
      (type === 'mfa' && mfaEnabled) ||
      (type === 'enforceAdmins' && next) ||
      (type === 'enforceAll' && next)
    ) {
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
      notify.success(`2FA ${next ? 'włączone' : 'wyłączone'} dla użytkowników`);
    } else if (type === 'enforceAdmins') {
      const ok = await saveBooleanSetting(
        'mfa_enforced_for_admins',
        next,
        'Whether MFA is required for admins',
      );
      if (!ok) return;
      setEnforceAdmins(next);
      if (next && !mfaEnabled) {
        const enabled = await saveBooleanSetting(
          'mfa_enabled',
          true,
          'Whether MFA/2FA is available to users',
        );
        if (enabled) setMfaEnabled(true);
      }
      notify.success(`Wymuszenie MFA dla administratorów ${next ? 'włączone' : 'wyłączone'}`);
    } else {
      const ok = await saveBooleanSetting(
        'mfa_enforced_for_all',
        next,
        'Whether MFA is required for all users',
      );
      if (!ok) return;
      setEnforceAll(next);
      if (next && !mfaEnabled) {
        const enabled = await saveBooleanSetting(
          'mfa_enabled',
          true,
          'Whether MFA/2FA is available to users',
        );
        if (enabled) setMfaEnabled(true);
      }
      notify.success(`Wymuszenie MFA dla wszystkich ${next ? 'włączone' : 'wyłączone'}`);
    }
    setConfirmMfa(null);

    const labels: Record<string, string> = {
      mfa: `MFA ${next ? 'włączone' : 'wyłączone'}`,
      enforceAdmins: `Wymuszenie MFA dla adminów ${next ? 'włączone' : 'wyłączone'}`,
      enforceAll: `Wymuszenie MFA dla wszystkich ${next ? 'włączone' : 'wyłączone'}`,
    };
    const {
      data: { user },
    } = await supabase.auth.getUser();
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
          description:
            'Wyłączenie MFA spowoduje również wyłączenie wymuszenia dla administratorów i wszystkich użytkowników. Użytkownicy z już skonfigurowanym TOTP nie będą go mogli używać do logowania.',
        };
      case 'enforceAdmins':
        return {
          title: 'Wymusić MFA dla administratorów?',
          description:
            'Administratorzy bez skonfigurowanego TOTP zostaną przekierowani do konfiguracji MFA i nie uzyskają dostępu do panelu do momentu jej ukończenia.',
        };
      case 'enforceAll':
        return {
          title: 'Wymusić MFA dla wszystkich użytkowników?',
          description:
            'Wszyscy użytkownicy bez skonfigurowanego TOTP zostaną zmuszeni do jego konfiguracji przy następnym logowaniu. Może to zablokować dostęp wielu użytkownikom.',
        };
    }
  };

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Metody logowania"
        description="Włącz lub wyłącz dostępne metody autoryzacji. Każda zmiana jest audytowana."
      >
        {enabledCount <= 1 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive dark:border-destructive/30">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="font-medium">
                Aktywna jest tylko jedna metoda logowania. Jej wyłączenie zablokuje dostęp do
                systemu.
              </p>
            </div>
          </div>
        )}

        {providers.length === 0 ? (
          <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            Brak skonfigurowanych dostawców logowania.
          </div>
        ) : (
          <div className="space-y-2">
            {providers.map((p) => {
              const meta = getProviderMeta(p);
              const isGoogle = p.provider_name.toLowerCase() === 'google';
              return (
                <LoginMethodCard
                  key={p.id}
                  icon={meta.icon}
                  name={meta.label}
                  typeLabel={p.provider_type}
                  description={meta.description}
                  enabled={p.is_enabled}
                  onToggle={() => handleProviderToggle(p)}
                >
                  {isGoogle && <GoogleProviderDetails isConfigured={p.is_configured} />}
                </LoginMethodCard>
              );
            })}
          </div>
        )}

        <ComingSoonProviders />
      </SettingsSection>

      <SettingsSection
        title="Uwierzytelnianie dwuskładnikowe (MFA / TOTP)"
        description="Zarządzaj dostępnością i wymuszeniem logowania dwuskładnikowego."
      >
        <MfaPolicyStatus
          mfaEnabled={mfaEnabled}
          enforceAdmins={enforceAdmins}
          enforceAll={enforceAll}
        />

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5" />
              Udostępnij MFA użytkownikom
            </p>
            <p className="text-xs text-muted-foreground">
              Użytkownik może skonfigurować TOTP w zakładce Profil. Po wyłączeniu nikt nie będzie
              mógł użyć drugiego składnika.
            </p>
          </div>
          <Switch
            checked={mfaEnabled}
            onCheckedChange={() => handleMfaAction('mfa')}
            disabled={mfaLoading}
          />
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Wymuś MFA dla administratorów</p>
            <p className="text-xs text-muted-foreground">
              Admin i super_admin bez MFA zostanie przekierowany do konfiguracji i nie wejdzie do
              panelu.
            </p>
          </div>
          <Switch
            checked={enforceAdmins}
            onCheckedChange={() => handleMfaAction('enforceAdmins')}
            disabled={mfaLoading || !mfaEnabled}
          />
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Wymuś MFA dla wszystkich użytkowników</p>
            <p className="text-xs text-muted-foreground">
              Każde konto bez TOTP zostanie skierowane do konfiguracji MFA przy najbliższym
              logowaniu.
            </p>
          </div>
          <Switch
            checked={enforceAll}
            onCheckedChange={() => handleMfaAction('enforceAll')}
            disabled={mfaLoading || !mfaEnabled}
          />
        </div>

        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          <p className="flex items-start gap-2">
            <UserCog className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Reset MFA konkretnemu użytkownikowi jest dostępny w widoku{' '}
              <Link to="/admin/users" className="font-medium text-primary hover:underline">
                Użytkownicy
              </Link>{' '}
              → szczegóły konta. Użytkownik bez wymuszenia może wyłączyć swoje MFA samodzielnie w
              ustawieniach profilu.
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Wymuszenie MFA może zablokować dostęp części użytkowników do czasu konfiguracji TOTP.
          </p>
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

      <ConfirmDialog
        open={!!confirmProvider}
        onOpenChange={(open) => {
          if (!open) setConfirmProvider(null);
        }}
        title={`Wyłączyć ${confirmProvider?.provider_name}?`}
        description={`Wyłączenie metody "${confirmProvider?.provider_name}" spowoduje, że użytkownicy nie będą mogli się nią logować. Upewnij się, że inna metoda logowania jest aktywna.`}
        confirmLabel="Wyłącz metodę"
        confirmVariant="destructive"
        onConfirm={() => {
          if (confirmProvider) executeProviderToggle(confirmProvider);
        }}
      />

      <ConfirmDialog
        open={!!confirmMfa}
        onOpenChange={(open) => {
          if (!open) setConfirmMfa(null);
        }}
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
