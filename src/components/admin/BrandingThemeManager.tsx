import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  deleteBrandingTheme,
  listBrandingThemes,
  saveBrandingTheme,
  setDefaultBrandingTheme,
  type BrandingThemeRecord,
} from '@/lib/brandingThemesApi';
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { notify } from '@/features/shared/helpers/messages';
import { Loader2, Save, Download, Trash2, Pencil, Palette, Plus, Star, ChevronDown, ArrowRight } from 'lucide-react';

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

const COLOR_LABELS: Record<string, string> = {
  primary_color: 'Primary', secondary_color: 'Secondary', background_color: 'Tło',
  foreground_color: 'Tekst', border_color: 'Border', sidebar_color: 'Sidebar',
  destructive_color: 'Destructive', muted_color: 'Muted',
  sidebar_hover_color: 'Sidebar Hover', sidebar_active_color: 'Sidebar Active',
  sidebar_foreground_color: 'Sidebar Tekst', sidebar_foreground_hover_color: 'Sidebar Tekst Hover',
  sidebar_foreground_active_color: 'Sidebar Tekst Active', sidebar_muted_foreground_color: 'Sidebar Muted',
  chart_1_color: 'Wykres 1', chart_2_color: 'Wykres 2', chart_3_color: 'Wykres 3',
  chart_4_color: 'Wykres 4', chart_5_color: 'Wykres 5', box_shadow_color: 'Cień',
};

type JsonObj = Record<string, unknown>;

type Theme = BrandingThemeRecord;

type BrandingData = Record<string, string | null>;

export type ThemeExtras = {
  typography: JsonObj;
  spacing: JsonObj;
  overrides: JsonObj;
  source?: string | null;
  sourceMeta?: JsonObj;
};

interface Props {
  branding: BrandingData | null;
  onLoadTheme: (
    colorData: Record<string, string | null>,
    borderRadius: string,
    boxShadow: string,
    extras?: ThemeExtras,
  ) => void;
}

function isColorString(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const s = v.trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)
    || /^(hsl|hsla|rgb|rgba)\s*\(/i.test(s);
}

function formatTokenValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function TokenSwatchOrText({ value }: { value: unknown }) {
  if (isColorString(value)) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-sm border border-border/60 shrink-0" style={{ backgroundColor: value }} />
        <code className="text-[11px] font-mono break-all">{value}</code>
      </span>
    );
  }
  return <code className="text-[11px] font-mono break-all">{formatTokenValue(value)}</code>;
}

function flattenTokens(obj: unknown, prefix = ''): Array<[string, unknown]> {
  if (!obj || typeof obj !== 'object') return [];
  const out: Array<[string, unknown]> = [];
  for (const [k, v] of Object.entries(obj as JsonObj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...flattenTokens(v, key));
    } else {
      out.push([key, v]);
    }
  }
  return out;
}

function TokenKVList({ data }: { data: JsonObj }) {
  const entries = flattenTokens(data);
  if (entries.length === 0) {
    return <p className="text-xs text-muted-foreground italic">Brak danych.</p>;
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-start gap-2 py-0.5 min-w-0">
          <span className="text-[11px] text-muted-foreground font-mono shrink-0 break-all max-w-[55%]">{k}</span>
          <span className="ml-auto min-w-0 break-all text-right"><TokenSwatchOrText value={v} /></span>
        </div>
      ))}
    </div>
  );
}

function ColorSwatch({ color, label, size = 'sm' }: { color: string | null | undefined; label?: string; size?: 'sm' | 'md' }) {
  const s = size === 'md' ? 'h-7 w-7' : 'h-5 w-5';
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div
        className={`${s} rounded-sm border border-border/50 shrink-0`}
        style={{ backgroundColor: color || 'transparent' }}
        title={color || 'nie ustawiono'}
      />
      {label && <span className="text-[9px] text-muted-foreground leading-tight text-center">{label}</span>}
    </div>
  );
}

function ComparisonRow({ field, themeValue, currentValue }: { field: string; themeValue: string | null; currentValue: string | null }) {
  const isDark = field.startsWith('dark_');
  const baseField = isDark ? field.replace('dark_', '') : field;
  const label = COLOR_LABELS[baseField] || baseField.replace(/_/g, ' ');
  const changed = themeValue !== currentValue && (themeValue || currentValue);

  return (
    <div className={`flex items-center gap-2 py-1 px-2 rounded text-xs ${changed ? 'bg-accent/50' : ''}`}>
      <span className="w-[120px] truncate text-muted-foreground" title={field}>{label}</span>
      <ColorSwatch color={currentValue} />
      <span className="text-[10px] text-muted-foreground font-mono w-[62px] truncate">{currentValue || '—'}</span>
      <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
      <ColorSwatch color={themeValue} />
      <span className="text-[10px] text-muted-foreground font-mono w-[62px] truncate">{themeValue || '—'}</span>
      {changed && <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 shrink-0">zmiana</Badge>}
    </div>
  );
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
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchThemes = useCallback(async () => {
    try {
      const data = await listBrandingThemes();
      setThemes(data);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Nie udało się pobrać motywów');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchThemes();

    const channel = supabase
      .channel('branding-themes-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'branding_themes',
        },
        () => {
          void fetchThemes();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchThemes]);

  const extractColors = (): Record<string, string | null> => {
    if (!branding) return {};
    const colors: Record<string, string | null> = {};
    COLOR_FIELDS.forEach((field) => { colors[field] = branding[field] || null; });
    return colors;
  };

  const handleSaveTheme = async () => {
    if (!themeName.trim()) { notify.error('Podaj nazwę motywu'); return; }
    setSaving(true);
    const colorData = extractColors();
    const payload = {
      name: themeName.trim(),
      description: themeDesc.trim(),
      tokens_json: colorData as any,
      border_radius: branding?.border_radius || '0.5rem',
      box_shadow: branding?.box_shadow || 'none',
    };

    try {
      await saveBrandingTheme({
        id: editTheme?.id,
        name: payload.name,
        description: payload.description,
        tokens_json: colorData,
        border_radius: payload.border_radius,
        box_shadow: payload.box_shadow,
      });
      notify.success(editTheme ? 'Motyw zaktualizowany' : 'Motyw zapisany');
      setSaveOpen(false);
      setEditTheme(null);
      await fetchThemes();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Nie udało się zapisać motywu');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadTheme = (theme: Theme) => {
    const extras: ThemeExtras = {
      typography: (theme.typography_json ?? {}) as JsonObj,
      spacing: (theme.spacing_json ?? {}) as JsonObj,
      overrides: (theme.overrides_json ?? {}) as JsonObj,
      source: theme.source ?? null,
      sourceMeta: (theme.source_meta ?? {}) as JsonObj,
    };
    onLoadTheme(theme.tokens_json, theme.border_radius, theme.box_shadow, extras);
    notify.success(`Wczytano motyw "${theme.name}" — pamiętaj o zapisaniu brandingu`);
  };

  const handleDeleteTheme = async () => {
    if (!deleteTheme) return;
    try {
      await deleteBrandingTheme(deleteTheme.id);
      notify.success('Motyw usunięty');
      await fetchThemes();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Nie udało się usunąć motywu');
    } finally {
      setDeleteTheme(null);
    }
  };

  const handleSetDefault = async (theme: Theme) => {
    try {
      await setDefaultBrandingTheme(theme.id);
      notify.success(`Motyw "${theme.name}" ustawiony jako domyślny`);
      await fetchThemes();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Nie udało się ustawić motywu domyślnego');
    }
  };

  const openEdit = (theme: Theme) => { setEditTheme(theme); setThemeName(theme.name); setThemeDesc(theme.description || ''); setSaveOpen(true); };
  const openSaveNew = () => { setEditTheme(null); setThemeName(''); setThemeDesc(''); setSaveOpen(true); };

  const ThemePreview = ({ colorData, borderRadius }: { colorData: Record<string, string | null>; borderRadius?: string }) => {
    const radius = borderRadius || '0.5rem';
    const light = {
      bg: colorData.background_color || '#ffffff', fg: colorData.foreground_color || '#1a1a1a',
      primary: colorData.primary_color || '#3b82f6', secondary: colorData.secondary_color || '#f1f5f9',
      muted: colorData.muted_color || '#f1f5f9', border: colorData.border_color || '#e2e8f0',
      destructive: colorData.destructive_color || '#ef4444', sidebar: colorData.sidebar_color || '#f8fafc',
    };
    const dark = {
      bg: colorData.dark_background_color || '#0a0a0a', fg: colorData.dark_foreground_color || '#fafafa',
      primary: colorData.dark_primary_color || '#3b82f6', secondary: colorData.dark_secondary_color || '#1e293b',
      muted: colorData.dark_muted_color || '#1e293b', border: colorData.dark_border_color || '#27272a',
      destructive: colorData.dark_destructive_color || '#ef4444', sidebar: colorData.dark_sidebar_color || '#111111',
    };
    const MiniUI = ({ c, label }: { c: typeof light; label: string }) => (
      <div className="flex flex-col overflow-hidden w-[120px] h-[72px] shrink-0" style={{ backgroundColor: c.bg, borderRadius: radius, border: `1px solid ${c.border}` }}>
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

  const lightFields = COLOR_FIELDS.filter(f => !f.startsWith('dark_'));
  const darkFields = COLOR_FIELDS.filter(f => f.startsWith('dark_'));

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
              <Collapsible
                key={theme.id}
                open={expandedId === theme.id}
                onOpenChange={(open) => setExpandedId(open ? theme.id : null)}
              >
                <div className="rounded-lg border border-border overflow-hidden">
                  <div className="flex items-start gap-4 p-3 hover:bg-muted/30 transition-colors">
                    <div className="shrink-0">
                      <ThemePreview colorData={theme.tokens_json} borderRadius={theme.border_radius} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium break-words">{theme.name}</p>
                      {theme.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 break-words">
                          {theme.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <Badge variant="outline" className="text-[10px]">{theme.border_radius}</Badge>
                        {theme.source === 'widgetlab' ? (
                          <Badge variant="secondary" className="text-[10px]">
                            WidgetLab{(theme.source_meta as JsonObj | null)?.schema_version ? ` v${String((theme.source_meta as JsonObj).schema_version)}` : ''}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">Manualny</Badge>
                        )}
                        {theme.is_default && (
                          <Badge className="text-[10px] bg-primary text-primary-foreground">Domyślny</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <CollapsibleTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Pokaż szczegóły">
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expandedId === theme.id ? 'rotate-180' : ''}`} />
                        </Button>
                      </CollapsibleTrigger>
                      <Button variant="ghost" size="icon" className={`h-8 w-8 ${theme.is_default ? 'text-yellow-500' : ''}`} onClick={() => handleSetDefault(theme)} title={theme.is_default ? 'Motyw domyślny' : 'Ustaw jako domyślny'}>
                        <Star className={`h-3.5 w-3.5 ${theme.is_default ? 'fill-current' : ''}`} />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleLoadTheme(theme)} title="Wczytaj motyw">
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(theme)} title="Nadpisz bieżącymi kolorami">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteTheme(theme)} title="Usuń motyw">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <CollapsibleContent>
                    <div className="border-t border-border bg-muted/10 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Porównanie kolorów: Aktualny → Motyw
                        </p>
                        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-accent/50" /> zmienione</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div>
                          <p className="text-[11px] font-semibold mb-2 text-foreground">☀️ Tryb jasny</p>
                          <div className="space-y-0.5">
                            {lightFields.map(field => (
                              <ComparisonRow
                                key={field}
                                field={field}
                                themeValue={theme.tokens_json[field] || null}
                                currentValue={branding?.[field] || null}
                              />
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold mb-2 text-foreground">🌙 Tryb ciemny</p>
                          <div className="space-y-0.5">
                            {darkFields.map(field => (
                              <ComparisonRow
                                key={field}
                                field={field}
                                themeValue={theme.tokens_json[field] || null}
                                currentValue={branding?.[field] || null}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 mt-3 pt-3 border-t border-border text-xs text-muted-foreground">
                        <span>Border radius: <code className="bg-muted px-1 rounded">{theme.border_radius}</code> {theme.border_radius !== (branding?.border_radius || '0.5rem') && <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 ml-1">zmiana</Badge>}</span>
                        <span>Box shadow: <code className="bg-muted px-1 rounded">{theme.box_shadow || 'none'}</code> {theme.box_shadow !== (branding?.box_shadow || 'none') && <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 ml-1">zmiana</Badge>}</span>
                      </div>

                      {(() => {
                        const typography = (theme.typography_json ?? {}) as JsonObj;
                        const spacing = (theme.spacing_json ?? {}) as JsonObj;
                        const overrides = (theme.overrides_json ?? {}) as JsonObj;
                        const hasTypography = Object.keys(typography).length > 0;
                        const hasSpacing = Object.keys(spacing).length > 0;
                        const overrideKeys = Object.keys(overrides);
                        const hasOverrides = overrideKeys.length > 0;
                        if (!hasTypography && !hasSpacing && !hasOverrides) return null;
                        return (
                          <div className="mt-4 pt-3 border-t border-border space-y-4">
                            {hasTypography && (
                              <div>
                                <p className="text-[11px] font-semibold mb-2 text-foreground uppercase tracking-wider">Typografia</p>
                                <TokenKVList data={typography} />
                              </div>
                            )}
                            {hasSpacing && (
                              <div>
                                <p className="text-[11px] font-semibold mb-2 text-foreground uppercase tracking-wider">Spacing</p>
                                <TokenKVList data={spacing} />
                              </div>
                            )}
                            {hasOverrides && (
                              <div>
                                <p className="text-[11px] font-semibold mb-2 text-foreground uppercase tracking-wider">Overrides komponentów</p>
                                <div className="space-y-3">
                                  {overrideKeys.sort().map((compKey) => {
                                    const compVal = overrides[compKey];
                                    if (!compVal || typeof compVal !== 'object') return null;
                                    return (
                                      <div key={compKey} className="rounded-md border border-border/60 bg-background/40 p-2.5">
                                        <p className="text-[10px] font-mono font-semibold text-muted-foreground uppercase mb-1.5">{compKey}</p>
                                        <TokenKVList data={compVal as JsonObj} />
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="flex justify-end mt-3">
                        <Button size="sm" onClick={() => handleLoadTheme(theme)}>
                          <Download className="mr-2 h-3.5 w-3.5" />
                          Wczytaj ten motyw
                        </Button>
                      </div>
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            ))}
          </div>
        )}

        <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editTheme ? 'Edytuj motyw' : 'Zapisz nowy motyw'}</DialogTitle>
              <DialogDescription>
                {editTheme ? 'Zaktualizuj nazwę/opis i nadpisz kolory bieżącymi ustawieniami.' : 'Aktualny zestaw kolorów zostanie zapisany jako nowy motyw.'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Nazwa motywu</Label>
                <Input value={themeName} onChange={(e) => setThemeName(e.target.value)} placeholder="np. Corporate Blue" />
              </div>
              <div className="space-y-2">
                <Label>Opis (opcjonalnie)</Label>
                <Input value={themeDesc} onChange={(e) => setThemeDesc(e.target.value)} placeholder="np. Oficjalna paleta firmowa" />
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

        <AlertDialog open={!!deleteTheme} onOpenChange={(open) => !open && setDeleteTheme(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Usunąć motyw?</AlertDialogTitle>
              <AlertDialogDescription>Motyw „{deleteTheme?.name}" zostanie trwale usunięty. Tej operacji nie można cofnąć.</AlertDialogDescription>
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
