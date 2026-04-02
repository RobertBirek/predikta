import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';

type BrandingRow = {
  id: string;
  app_name: string;
  app_description: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  logo_square_url: string | null;
  logo_horizontal_url: string | null;
  logo_dark_url: string | null;
  favicon_url: string | null;
  custom_css: string | null;
};

export default function BrandingSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [branding, setBranding] = useState<BrandingRow | null>(null);

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('branding_settings').select('*').limit(1).single();
      if (data) setBranding(data as unknown as BrandingRow);
      setLoading(false);
    };
    fetch();
  }, []);

  const handleSave = async () => {
    if (!branding) return;
    setSaving(true);
    const { error } = await supabase.from('branding_settings').update({
      app_name: branding.app_name,
      app_description: branding.app_description,
      primary_color: branding.primary_color,
      secondary_color: branding.secondary_color,
      logo_square_url: branding.logo_square_url,
      logo_horizontal_url: branding.logo_horizontal_url,
      logo_dark_url: branding.logo_dark_url,
      favicon_url: branding.favicon_url,
    }).eq('id', branding.id);
    setSaving(false);
    if (error) toast.error(error.message);
    else toast.success('Branding zapisany');
  };

  const update = (field: string, value: string) => setBranding(b => b ? { ...b, [field]: value } : b);

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Tożsamość aplikacji</CardTitle>
          <CardDescription>Nazwa i opis widoczne w interfejsie</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>Nazwa aplikacji</Label><Input value={branding?.app_name || ''} onChange={(e) => update('app_name', e.target.value)} /></div>
          <div className="space-y-2"><Label>Opis</Label><Input value={branding?.app_description || ''} onChange={(e) => update('app_description', e.target.value)} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Kolory</CardTitle>
          <CardDescription>Kolory główne aplikacji (format HEX)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Kolor główny (primary)</Label>
              <div className="flex gap-2 items-center">
                <input type="color" value={branding?.primary_color || '#1e293b'} onChange={(e) => update('primary_color', e.target.value)} className="h-10 w-10 rounded border cursor-pointer" />
                <Input value={branding?.primary_color || ''} onChange={(e) => update('primary_color', e.target.value)} className="flex-1" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Kolor dodatkowy (secondary)</Label>
              <div className="flex gap-2 items-center">
                <input type="color" value={branding?.secondary_color || '#64748b'} onChange={(e) => update('secondary_color', e.target.value)} className="h-10 w-10 rounded border cursor-pointer" />
                <Input value={branding?.secondary_color || ''} onChange={(e) => update('secondary_color', e.target.value)} className="flex-1" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Logotypy</CardTitle>
          <CardDescription>URL-e do logotypów (Supabase Storage lub zewnętrzne)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>Logo kwadratowe (1:1)</Label><Input value={branding?.logo_square_url || ''} onChange={(e) => update('logo_square_url', e.target.value)} placeholder="https://..." /></div>
          <div className="space-y-2"><Label>Logo horyzontalne (3:1)</Label><Input value={branding?.logo_horizontal_url || ''} onChange={(e) => update('logo_horizontal_url', e.target.value)} placeholder="https://..." /></div>
          <div className="space-y-2"><Label>Logo ciemny motyw</Label><Input value={branding?.logo_dark_url || ''} onChange={(e) => update('logo_dark_url', e.target.value)} placeholder="https://..." /></div>
          <div className="space-y-2"><Label>Favicon</Label><Input value={branding?.favicon_url || ''} onChange={(e) => update('favicon_url', e.target.value)} placeholder="https://..." /></div>
        </CardContent>
      </Card>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz branding
      </Button>
    </div>
  );
}
