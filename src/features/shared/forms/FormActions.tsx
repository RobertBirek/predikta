import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LABELS } from '@/features/shared/helpers/messages';

type FormActionsProps = {
  /** Tekst przycisku zatwierdzającego. Domyślnie "Zapisz". */
  submitLabel?: string;
  /** Tekst przycisku anulowania. Gdy brak `onCancel`, przycisk się nie renderuje. */
  cancelLabel?: string;
  onCancel?: () => void;
  /** Stan wysyłki — blokuje przyciski i pokazuje spinner. */
  loading?: boolean;
  /** Dodatkowo blokuje submit (np. !isDirty). */
  disabled?: boolean;
  submitVariant?: 'default' | 'destructive';
  /** Wyrównanie rzędu przycisków. Domyślnie do prawej. */
  align?: 'left' | 'right' | 'between';
  /** Typ przycisku submit — domyślnie 'submit' (formularz RHF). */
  submitType?: 'submit' | 'button';
  onSubmit?: () => void;
};

const ALIGN_CLASS: Record<NonNullable<FormActionsProps['align']>, string> = {
  left: 'justify-start',
  right: 'justify-end',
  between: 'justify-between',
};

/** Spójny rząd przycisków formularza (submit + opcjonalny anuluj). */
export function FormActions({
  submitLabel = LABELS.save,
  cancelLabel = LABELS.cancel,
  onCancel,
  loading = false,
  disabled = false,
  submitVariant = 'default',
  align = 'right',
  submitType = 'submit',
  onSubmit,
}: FormActionsProps) {
  return (
    <div className={`flex items-center gap-2 ${ALIGN_CLASS[align]}`}>
      {onCancel && (
        <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>
          {cancelLabel}
        </Button>
      )}
      <Button
        type={submitType}
        variant={submitVariant}
        onClick={submitType === 'button' ? onSubmit : undefined}
        disabled={loading || disabled}
      >
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {submitLabel}
      </Button>
    </div>
  );
}
