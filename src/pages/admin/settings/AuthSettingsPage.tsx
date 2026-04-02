import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

type Provider = {
  id: string;
  provider_name: string;
  provider_type: string;
  is_enabled: boolean;
  config: any;
  display_order: number;
};

export default function AuthSettingsPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('auth_providers').select('*').order('display_order');
      if (data) setProviders(data as unknown as Provider[]);
      setLoading(false);
    };
    fetch();
  }, []);

  const toggleProvider = async (provider: Provider) => {
    // Don't allow disabling the last enabled provider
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
      toast.success(`${(provider.config as any)?.label || provider.provider_name} ${!provider.is_enabled ? 'włączony' : 'wyłączony'}`);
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
                    <span className="font-medium">{(p.config as any)?.label || p.provider_name}</span>
                    <Badge variant="secondary">{p.provider_type}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{p.provider_name}</p>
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
