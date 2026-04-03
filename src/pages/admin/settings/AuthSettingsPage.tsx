import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, Shield } from 'lucide-react';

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

  useEffect(() => {
    const fetchProviders = async () => {
      const { data } = await supabase.from('auth_providers_safe' as any).select('*').order('display_order');
      if (data) setProviders(data as unknown as ProviderSafe[]);
      setLoading(false);
    };
    const fetchMfaSetting = async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'mfa_enabled')
        .maybeSingle();
      if (data?.value === true || data?.value === 'true') setMfaEnabled(true);
      setMfaLoading(false);
    };
    fetchProviders();
    fetchMfaSetting();
  }, []);

  const toggleProvider = async (provider: ProviderSafe) => {
    const enabledCount = providers.filter(p => p.is_enabled).length;
    if (provider.is_enabled && enabledCount <= 1) {
      toast.error('Nie można wyłączyć ostatniej metody logowania');
      return;
    }

    const { error } = await supabase.from('auth_providers')
      .update({ is_enabled: !provider.is_enabled })
      .eq('id', provider.id);

    if (error) {
      toast.error(error.message);
    } else {
      setProviders(ps => ps.map(p => p.id === provider.id ? { ...p, is_enabled: !p.is_enabled } : p));
      toast.success(`${provider.provider_name} ${!provider.is_enabled ? 'włączony' : 'wyłączony'}`);
    }
  };

  const toggleMfa = async () => {
    const newVal = !mfaEnabled;
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key: 'mfa_enabled', value: newVal as any, description: 'Whether MFA/2FA is available to users' }, { onConflict: 'key' });
    if (error) {
      toast.error('Nie udało się zmienić ustawienia MFA');
      return;
    }
    setMfaEnabled(newVal);
    toast.success(`2FA ${newVal ? 'włączone' : 'wyłączone'} dla użytkowników`);
  };

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Metody logowania</CardTitle>
          <CardDescription>Włącz lub wyłącz dostępne metody autoryzacji</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {providers.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border p-4">
              <div className="flex items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{p.provider_name}</span>
                    <Badge variant="secondary">{p.provider_type}</Badge>
                  </div>
                </div>
              </div>
              <Switch checked={p.is_enabled} onCheckedChange={() => toggleProvider(p)} />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* MFA/2FA Toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Uwierzytelnianie dwuskładnikowe (2FA)
          </CardTitle>
          <CardDescription>
            Pozwól użytkownikom włączyć 2FA z aplikacją TOTP (Google Authenticator itp.)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <p className="font-medium">Udostępnij 2FA użytkownikom</p>
              <p className="text-sm text-muted-foreground">
                Gdy włączone, użytkownicy mogą aktywować 2FA w swoim profilu
              </p>
            </div>
            <Switch
              checked={mfaEnabled}
              onCheckedChange={toggleMfa}
              disabled={mfaLoading}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">
            Konfiguracja kluczy OAuth i szczegółów dostawców jest zarządzana z poziomu Lovable Cloud.
            Dodatkowe metody logowania (Apple, Facebook itp.) mogą być dodane w przyszłości.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
