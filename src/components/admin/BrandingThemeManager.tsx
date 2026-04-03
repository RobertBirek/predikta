import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Loader2, Save, Download, Trash2, Pencil, Palette, Plus, Star } from 'lucide-react';

// Color fields that are stored in the theme
const COLOR_FIELDS = [
  'primary_color', 'secondary_color', 'background_color', 'foreground_color',
  'border_color', 'sidebar_color', 'destructive_color', 'muted_color',
  'sidebar_hover_color', 'sidebar_active_color', 'sidebar_foreground_color',
  'sidebar_foreground_hover_color', 'sidebar_foreground_active_color',
  'sidebar_muted_foreground_color',
  'chart_1_color', 'chart_2_color', 'chart_3_color', 'chart_4_color', 'chart_5_color',
  'box_shadow_color',
  'dark_primary_color', 'dark_secondary_color', 'dark_background_color', 'dark_foreground_color',
  'dark_border_color', 'dark_sidebar_color', 'dark_destructive_color', 'dark_muted_color',
  'dark_sidebar_hover_color', 'dark_sidebar_active_color', 'dark_sidebar_foreground_color',
  'dark_sidebar_foreground_hover_color', 'dark_sidebar_foreground_active_color',
  'dark_sidebar_muted_foreground_color',
  'dark_chart_1_color', 'dark_chart_2_color', 'dark_chart_3_color', 'dark_chart_4_color', 'dark_chart_5_color',
  'dark_box_shadow_color',
] as const;

type Theme = {
  id: string;
  name: string;
  description: string;
  color_data: Record<string, string | null>;
  border_radius: string;
  box_shadow: string;
  is_default: boolean;
  created_at: string;
};

type BrandingData = Record<string, string | null>;

interface Props {
  branding: BrandingData | null;
  onLoadTheme: (colorData: Record<string, string | null>, borderRadius: string, boxShadow: string) => void;
}

export default function BrandingThemeManager({ branding, onLoadTheme }: Props) {
  const [themes, setThemes] = useState<Theme[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [editTheme, setEditTheme] = useState<Theme | null>(null);
  const [deleteTheme, setDeleteTheme] = useState<Theme | null>(null);
  const [themeName, setThemeName] = useState('');
  const [themeDesc, setThemeDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchThemes = async () => {
    const { data } = await supabase
      .from('branding_themes')
      .select('*')
      .order('created_at', { ascending: false });
    setThemes((data as unknown as Theme[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    fetchThemes();
  }, []);

  const extractColors = (): Record<string, string | null> => {
    if (!branding) return {};
    const colors: Record<string, string | null> = {};
    COLOR_FIELDS.forEach((field) => {
      colors[field] = branding[field] || null;
    });
    return colors;
  };

  const handleSaveTheme = async () => {
    if (!themeName.trim()) {
      toast.error('Podaj nazwę motywu');
      return;
    }
    setSaving(true);
    const colorData = extractColors();

    if (editTheme) {
      const { error } = await supabase
        .from('branding_themes')
        .update({
          name: themeName.trim(),
          description: themeDesc.trim(),
          color_data: colorData as any,
          border_radius: branding?.border_radius || '0.5rem',
          box_shadow: branding?.box_shadow || 'none',
        })
        .eq('id', editTheme.id);
      
      setSaving(false);
      if (error) {
        toast.error(error.message);
      } else {
        toast.success('Motyw zaktualizowany');
        setSaveOpen(false);
        setEditTheme(null);
        fetchThemes();
      }
    } else {
      const { error } = await supabase
        .from('branding_themes')
        .insert({
          name: themeName.trim(),
          description: themeDesc.trim(),
          color_data: colorData as any,
          border_radius: branding?.border_radius || '0.5rem',
          box_shadow: branding?.box_shadow || 'none',
        } as any);
      
      setSaving(false);
      if (error) {
        toast.error(error.message);
      } else {
        toast.success('Motyw zapisany');
        setSaveOpen(false);
        fetchThemes();
      }
    }
  };

  const handleLoadTheme = (theme: Theme) => {
    onLoadTheme(theme.color_data, theme.border_radius, theme.box_shadow);
    toast.success(`Wczytano motyw "${theme.name}" — pamiętaj o zapisaniu brandingu`);
  };

  const handleDeleteTheme = async () => {
    if (!deleteTheme) return;
    const { error } = await supabase
      .from('branding_themes')
      .delete()
      .eq('id', deleteTheme.id);
    
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Motyw usunięty');
      fetchThemes();
    }
    setDeleteTheme(null);
  };

  const handleSetDefault = async (theme: Theme) => {
    // Clear existing default first, then set the new one
    await supabase
      .from('branding_themes')
      .update({ is_default: false } as any)
      .eq('is_default', true);
    
    const { error } = await supabase
      .from('branding_themes')
      .update({ is_default: true } as any)
      .eq('id', theme.id);
    
    if (error) {
      toast.error(error.message);
    } else {
      toast.success(`Motyw "${theme.name}" ustawiony jako domyślny`);
      fetchThemes();
    }
  };

  const openEdit = (theme: Theme) => {
    setEditTheme(theme);
    setThemeName(theme.name);
    setThemeDesc(theme.description || '');
    setSaveOpen(true);
  };

  const openSaveNew = () => {
    setEditTheme(null);
    setThemeName('');
    setThemeDesc('');
    setSaveOpen(true);
  };

  // Mini preview card showing a mock UI with theme colors
  const ThemePreview = ({ colorData, borderRadius }: { colorData: Record<string, string | null>; borderRadius?: string }) => {
    const radius = borderRadius || '0.5rem';
    const light = {
      bg: colorData.background_color || '#ffffff',
      fg: colorData.foreground_color || '#1a1a1a',
      primary: colorData.primary_color || '#3b82f6',
      secondary: colorData.secondary_color || '#f1f5f9',
      muted: colorData.muted_color || '#f1f5f9',
      border: colorData.border_color || '#e2e8f0',
      destructive: colorData.destructive_color || '#ef4444',
      sidebar: colorData.sidebar_color || '#f8fafc',
    };
    const dark = {
      bg: colorData.dark_background_color || '#0a0a0a',
      fg: colorData.dark_foreground_color || '#fafafa',
      primary: colorData.dark_primary_color || '#3b82f6',
      secondary: colorData.dark_secondary_color || '#1e293b',
      muted: colorData.dark_muted_color || '#1e293b',
      border: colorData.dark_border_color || '#27272a',
      destructive: colorData.dark_destructive_color || '#ef4444',
      sidebar: colorData.dark_sidebar_color || '#111111',
    };

    const MiniUI = ({ c, label }: { c: typeof light; label: string }) => (
      <div
        className="flex flex-col overflow-hidden w-[120px] h-[72px] shrink-0"
        style={{ backgroundColor: c.bg, borderRadius: radius, border: `1px solid ${c.border}` }}
      >
        <div className="flex items-center gap-1 px-1.5 py-1" style={{ borderBottom: `1px solid ${c.border}` }}>
          <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.primary }} />
          <span className="text-[7px] font-medium" style={{ color: c.fg }}>{label}</span>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="w-[28px] flex flex-col gap-0.5 p-1" style={{ backgroundColor: c.sidebar, borderRight: `1px solid ${c.border}` }}>
            <div className="h-1.5 rounded-sm" style={{ backgroundColor: c.primary, opacity: 0.9 }} />
            <div className="h-1.5 rounded-sm" style={{ backgroundColor: c.muted }} />
            <div className="h-1.5 rounded-sm" style={{ backgroundColor: c.muted }} />
          </div>
          <div className="flex-1 p-1.5 flex flex-col gap-1">
            <div className="flex gap-1">
              <div className="h-2.5 flex-1 rounded-sm" style={{ backgroundColor: c.primary, borderRadius: `calc(${radius} / 2)` }} />
              <div className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: c.destructive, borderRadius: `calc(${radius} / 2)` }} />
            </div>
            <div className="h-1.5 w-3/4 rounded-sm" style={{ backgroundColor: c.muted }} />
            <div className="h-1.5 w-1/2 rounded-sm" style={{ backgroundColor: c.secondary }} />
          </div>
        </div>
      </div>
    );

    return (
      <div className="flex gap-1.5">
        <MiniUI c={light} label="Light" />
        <MiniUI c={dark} label="Dark" />
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Motywy kolorystyczne
          </CardTitle>
          <CardDescription>Zapisuj i wczytuj zestawy kolorów jako motywy</CardDescription>
        </div>
        <Button onClick={openSaveNew} size="sm">
          <Plus className="mr-2 h-3.5 w-3.5" />
          Zapisz jako motyw
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : themes.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Brak zapisanych motywów. Zapisz aktualny zestaw kolorów jako motyw.
          </p>
        ) : (
          <div className="grid gap-3">
            {themes.map((theme) => (
              <div
                key={theme.id}
                className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ThemePreview colorData={theme.color_data} borderRadius={theme.border_radius} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{theme.name}</p>
                    {theme.description && (
                      <p className="text-xs text-muted-foreground truncate">{theme.description}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {theme.border_radius}
                  </Badge>
                  {theme.is_default && (
                    <Badge className="text-[10px] shrink-0 bg-primary text-primary-foreground">
                      Domyślny
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0 ml-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-8 w-8 ${theme.is_default ? 'text-yellow-500' : ''}`}
                    onClick={() => handleSetDefault(theme)}
                    title={theme.is_default ? 'Motyw domyślny' : 'Ustaw jako domyślny'}
                  >
                    <Star className={`h-3.5 w-3.5 ${theme.is_default ? 'fill-current' : ''}`} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleLoadTheme(theme)}
                    title="Wczytaj motyw"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => openEdit(theme)}
                    title="Nadpisz bieżącymi kolorami"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={() => setDeleteTheme(theme)}
                    title="Usuń motyw"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Save / Edit Dialog */}
        <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editTheme ? 'Edytuj motyw' : 'Zapisz nowy motyw'}</DialogTitle>
              <DialogDescription>
                {editTheme
                  ? 'Zaktualizuj nazwę/opis i nadpisz kolory bieżącymi ustawieniami.'
                  : 'Aktualny zestaw kolorów zostanie zapisany jako nowy motyw.'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Nazwa motywu</Label>
                <Input
                  value={themeName}
                  onChange={(e) => setThemeName(e.target.value)}
                  placeholder="np. Corporate Blue"
                />
              </div>
              <div className="space-y-2">
                <Label>Opis (opcjonalnie)</Label>
                <Input
                  value={themeDesc}
                  onChange={(e) => setThemeDesc(e.target.value)}
                  placeholder="np. Oficjalna paleta firmowa"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSaveOpen(false)}>Anuluj</Button>
              <Button onClick={handleSaveTheme} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {editTheme ? 'Zapisz zmiany' : 'Zapisz motyw'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation */}
        <AlertDialog open={!!deleteTheme} onOpenChange={(open) => !open && setDeleteTheme(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Usunąć motyw?</AlertDialogTitle>
              <AlertDialogDescription>
                Motyw „{deleteTheme?.name}" zostanie trwale usunięty. Tej operacji nie można cofnąć.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Anuluj</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteTheme}>Usuń</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
