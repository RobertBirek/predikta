import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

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

  useEffect(() => {
    const fetch = async () => {
      // Use the safe view that excludes config/secrets
      const { data } = await supabase.from('auth_providers_safe' as any).select('*').order('display_order');
      if (data) setProviders(data as unknown as ProviderSafe[]);
      setLoading(false);
    };
    fetch();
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
