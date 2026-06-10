import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { SettingsField } from '@/features/shared/forms/SettingsField';
import { Image } from 'lucide-react';
import type { FieldDef } from '../types';

type DynamicFieldProps = {
  fieldKey: string;
  def: FieldDef;
  value: unknown;
  onChange: (key: string, value: unknown) => void;
  onOpenMedia?: (key: string) => void;
};

export default function DynamicField({ fieldKey, def, value, onChange, onOpenMedia }: DynamicFieldProps) {
  const renderInput = () => {
    switch (def.type) {
      case 'text':
        return (
          <Input
            id={fieldKey}
            value={String(value ?? '')}
            onChange={(e) => onChange(fieldKey, e.target.value)}
          />
        );
      case 'textarea':
        return (
          <Textarea
            id={fieldKey}
            value={String(value ?? '')}
            onChange={(e) => onChange(fieldKey, e.target.value)}
            rows={4}
          />
        );
      case 'select':
        return (
          <Select
            value={String(value ?? '')}
            onValueChange={(v) => onChange(fieldKey, v)}
          >
            <SelectTrigger id={fieldKey}>
              <SelectValue placeholder="Wybierz..." />
            </SelectTrigger>
            <SelectContent>
              {(def.options ?? []).map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      case 'color':
        return (
          <div className="flex gap-2">
            <Input
              id={fieldKey}
              type="color"
              className="w-12 p-1"
              value={String(value ?? '#000000')}
              onChange={(e) => onChange(fieldKey, e.target.value)}
            />
            <Input
              value={String(value ?? '')}
              onChange={(e) => onChange(fieldKey, e.target.value)}
              placeholder="#hex"
            />
          </div>
        );
      case 'image':
        return (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input
                id={fieldKey}
                value={String(value ?? '')}
                onChange={(e) => onChange(fieldKey, e.target.value)}
                placeholder="URL obrazu"
                className="flex-1"
              />
              {onOpenMedia && (
                <Button type="button" variant="outline" size="icon" onClick={() => onOpenMedia(fieldKey)} title="Media">
                  <Image className="h-4 w-4" />
                </Button>
              )}
            </div>
            {value && typeof value === 'string' && (
              <img src={value} alt="Podgląd" className="h-24 w-auto rounded border object-cover" />
            )}
          </div>
        );
      case 'repeater':
        return (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Edycja elementów powtarzalnych dostępna w sekcji nadrzędnej.
            </p>
          </div>
        );
      default:
        return (
          <Input
            id={fieldKey}
            value={String(value ?? '')}
            onChange={(e) => onChange(fieldKey, e.target.value)}
          />
        );
    }
  };

  return (
    <SettingsField
      id={fieldKey}
      label={def.label}
      hint={def.hint}
    >
      {renderInput()}
    </SettingsField>
  );
}
