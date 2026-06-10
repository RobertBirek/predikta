import { useState, useEffect, useRef } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { FormActions } from '@/features/shared/forms/FormActions';
import { Upload, Trash2, Eye, EyeOff } from 'lucide-react';
import { notify } from '@/features/shared/helpers/messages';
import { renderSection } from '@/features/landing/utils/dynamicComponent';
import type { LandingSectionRow } from '@/features/landing/types';

type CustomComponentSheetProps = {
  section: LandingSectionRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (id: string, updates: Partial<Pick<LandingSectionRow, 'component_code' | 'component_fields'>>) => Promise<void>;
};

export default function CustomComponentSheet({
  section,
  open,
  onOpenChange,
  onSave,
}: CustomComponentSheetProps) {
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (section) {
      setCode(section.component_code ?? '');
      setShowPreview(false);
    }
  }, [section]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file || !file.name.endsWith('.tsx')) {
      notify.error('Przeciągnij plik .tsx');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setCode(text);
      notify.success('Plik wczytany');
    };
    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleClear = () => {
    setCode('');
  };

  const handleSave = async () => {
    if (!section) return;
    setSaving(true);
    try {
      await onSave(section.id, { component_code: code || null, component_fields: null });
      onOpenChange(false);
      notify.success(code ? 'Kod zapisany' : 'Kod usunięty');
    } finally {
      setSaving(false);
    }
  };

  if (!section) return null;

  const previewSection: LandingSectionRow = { ...section, component_code: showPreview ? code : null };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Kod niestandardowy — {section.section_type}</SheetTitle>
          <SheetDescription>
            Przeciągnij plik .tsx z Claude Design lub wklej kod ręcznie.
            Kod będzie renderowany zamiast domyślnego komponentu sekcji.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-4">
          <div
            ref={dropRef}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            className="rounded-lg border-2 border-dashed p-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30 cursor-pointer"
          >
            <Upload className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">Upuść plik .tsx tutaj</p>
            <p className="text-xs text-muted-foreground">lub wklej kod w polu poniżej</p>
          </div>

          <SettingsField id="code" label="Kod komponentu" hint="Kod React + TypeScript (JSX). Export default nie jest wymagany — zwróć JSX.">
            <div className="relative">
              <Textarea
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={18}
                className="font-mono text-xs"
                placeholder={`return (\n  <section className="py-16 text-center">\n    <h2 className="text-3xl font-bold">{content.headline}</h2>\n  </section>\n);`}
              />
              {code && (
                <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 h-6 w-6" onClick={handleClear}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
            </div>
          </SettingsField>

          {code && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowPreview(!showPreview)}>
                  {showPreview ? <EyeOff className="mr-1 h-4 w-4" /> : <Eye className="mr-1 h-4 w-4" />}
                  {showPreview ? 'Ukryj podgląd' : 'Podgląd'}
                </Button>
              </div>
              {showPreview && (
                <div className="rounded-lg border bg-card overflow-hidden">
                  <div className="border-b bg-muted/30 px-3 py-1 text-xs text-muted-foreground">
                    Podgląd na żywo — może zawierać błędy
                  </div>
                  <div className="max-h-96 overflow-y-auto">
                    {renderSection(previewSection)}
                  </div>
                </div>
              )}
            </div>
          )}

          <FormActions
            submitLabel={code ? 'Zapisz kod' : 'Usuń kod'}
            onCancel={() => onOpenChange(false)}
            loading={saving}
            onSubmit={handleSave}
            submitType="button"
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
