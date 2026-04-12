# UX_UI_GUIDELINES.md

## Cel
Zapewnić spójny, skalowalny i przewidywalny UX dla Core Admin Panel.

## Zasada nadrzędna
Jeśli projekt został już ułożony w Lovable, obecny wygląd, układ, routing i flow są chronione. Zmiany należy wprowadzać lokalnie i komponentowo, bez nieuzgodnionej przebudowy.

## Charakter interfejsu
- profesjonalny
- nowoczesny
- spokojny wizualnie
- enterprise-light
- polskojęzyczny

## Co kontroluje Lovable
- layout
- routing
- nawigację
- strukturę stron
- układ sekcji
- wizualny standard komponentów
- ogólną kompozycję dashboardów i settings

## Czego nie zmienia Codex bez zgody
- sidebar
- breadcrumbs
- page layout
- nazwy ekranów
- kolejność sekcji
- design system
- spacing
- typografia
- kolorystyka
- flow użytkownika

## Kontrakt reusable infrastructure
Każdy nowy moduł powinien używać:
- PageHeader
- DataTable
- ConfirmDialog
- PermissionGate
- StatusBadge
- EmptyState
- LoadingState
- ErrorState

## Struktura strony
Każda strona wewnętrzna powinna mieć:
- tytuł,
- opis celu strony,
- breadcrumbs,
- toolbar z głównymi akcjami,
- obszar główny,
- stany loading / empty / error.

## Nawigacja
- lewy sidebar z grupami modułów,
- możliwość zwijania sidebara,
- breadcrumbs na stronach wewnętrznych,
- command menu / Ctrl+K,
- wyraźny podział user area i admin area.

## Tabele
Wspólny standard:
- search
- filters
- sort
- pagination
- bulk actions
- status badges
- row actions
- przejście do szczegółów

## Formularze
- sekcje logicznie pogrupowane,
- jasne etykiety po polsku,
- helper text przy polach krytycznych,
- inline validation,
- przewidywalny układ przycisków.

## Akcje krytyczne
Akcje takie jak:
- usunięcie użytkownika,
- zmiana statusu użytkownika,
- zmiana ról,
- zmiana permissions,
- zmiana auth providers,
- zmiana SMTP,
- włączenie maintenance mode,
- aktywacja motywu,
- test dispatch webhooka

muszą mieć:
- confirm dialog,
- opis skutku,
- success/error feedback.

## Statusy
Ujednolicony wzorzec badge:
- active
- inactive
- suspended
- invited
- deleted
- maintenance on/off
- webhook success/failure
- notification read/unread

## Branding i theming
- wszystkie kolory przez CSS variables,
- brak hardcoded kolorów,
- aktywny theme wpływa globalnie,
- logotypy i favicon są elementem konfiguracji,
- komponenty wspierają light/dark/system.

## Dostępność
- focus states,
- kontrast,
- obsługa klawiatury,
- jasna hierarchia nagłówków,
- aria tam, gdzie potrzebne.
