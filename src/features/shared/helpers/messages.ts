import { toast } from 'sonner';

/**
 * Jednolity słownik komunikatów i etykiet UI (PL) oraz cienki wrapper na `sonner`.
 *
 * Cel: jedno źródło prawdy dla tekstów toastów i przycisków, aby uniknąć rozsypanych
 * wariantów typu "SMTP zapisany" / "Ustawienia zapisane" / "Profil zaktualizowany".
 *
 * Użycie:
 *   notify.success(MSG.SAVED);
 *   notify.error(MSG.SAVE_ERROR, e instanceof Error ? e.message : undefined);
 */

/** Standardowe tytuły powiadomień o wyniku akcji. */
export const MSG = {
  SAVED: 'Zapisano zmiany',
  CREATED: 'Utworzono',
  UPDATED: 'Zaktualizowano',
  DELETED: 'Usunięto',
  ACTIVATED: 'Aktywowano',
  DEACTIVATED: 'Dezaktywowano',
  SENT: 'Wysłano',
  // Błędy ogólne
  SAVE_ERROR: 'Nie udało się zapisać zmian',
  LOAD_ERROR: 'Nie udało się pobrać danych',
  ACTION_ERROR: 'Operacja nie powiodła się',
} as const;

/** Spójne etykiety przycisków akcji. */
export const LABELS = {
  save: 'Zapisz',
  cancel: 'Anuluj',
  create: 'Utwórz',
  add: 'Dodaj',
  edit: 'Edytuj',
  delete: 'Usuń',
  remove: 'Usuń',
  confirm: 'Potwierdź',
  test: 'Testuj',
  close: 'Zamknij',
  back: 'Wróć',
  retry: 'Spróbuj ponownie',
} as const;

/** Tekst pytania potwierdzającego destrukcyjną akcję. */
export function confirmDeleteText(what: string): string {
  return `Czy na pewno chcesz usunąć: ${what}? Tej operacji nie można cofnąć.`;
}

/**
 * Drugi argument: albo prosty opis (string), albo pełny obiekt opcji sonner
 * (`{ description, action, ... }`). Dzięki temu wrapper jest zgodny zarówno z
 * `notify.error('Tytuł', 'opis')`, jak i z `notify.error('Tytuł', { description })`.
 */
type NotifyDetail = string | Parameters<typeof toast>[1];

function toOptions(detail?: NotifyDetail) {
  if (detail == null) return undefined;
  return typeof detail === 'string' ? { description: detail } : detail;
}

/** Wrapper na sonner ujednolicający format: tytuł + opcjonalny opis/opcje. */
export const notify = {
  success(title: string, detail?: NotifyDetail) {
    toast.success(title, toOptions(detail));
  },
  error(title: string, detail?: NotifyDetail) {
    toast.error(title, toOptions(detail));
  },
  info(title: string, detail?: NotifyDetail) {
    toast(title, toOptions(detail));
  },
};
